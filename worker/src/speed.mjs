// Speed log: every 15 minutes, for each online site, record internet latency
// and packet loss (pings run FROM the site's AP through the Ruijie console),
// the AP's link to the Starlink kit (for Unit C that crosses the bridge from
// Jambanja), the last 10 minutes of traffic, Wi-Fi channel load and client
// signal. Logging only: no SMS, no changes to the network.
//
// It reuses the console session the blocker keeps in KV and never signs in
// itself, so it can't add password attempts. If that session has expired the
// run is skipped; the blocker renews it within 5 minutes.
//
// One KV read and one KV write per run: a record per Harare day under
// speed-log:YYYY-MM-DD, kept 60 days.

import { RuijieConsole } from "./console.mjs";
import { BLOCKER_STATE_KEY } from "./blocker.mjs";
import { createBudget, requiredEnv } from "./shared.mjs";

export const SPEED_LOG_PREFIX = "speed-log:";
export const SPEED_RULES = {
  targets: { internet1: "1.1.1.1", internet2: "8.8.8.8", local: "192.168.100.1" },
  // Wireless bridges to read signal from: the Jambanja end of the Unit C link.
  bridges: [{ name: "Unit C bridge", groupId: 9106747, sn: "G1UQ41103189B" }],
  weakRssi: -75,
  veryWeakRssi: -85,
  keepDays: 60,
};

export function harareDate(date) {
  return new Date(date.getTime() + 2 * 3600_000).toISOString().slice(0, 10);
}

export function parsePing(text = "") {
  const loss = /(\d+)% packet loss/.exec(text);
  const times = [...text.matchAll(/time=([\d.]+) ms/g)].map((match) => Number(match[1]));
  if (!loss) return { loss: null, avg: null, max: null };
  const avg = times.length ? round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  return { loss: Number(loss[1]), avg, max: times.length ? round(Math.max(...times)) : null };
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

export async function runSpeedLog(env, { fetchImpl = fetch, now = () => new Date() } = {}) {
  const startedAt = now();
  const budget = createBudget(undefined, fetchImpl);
  const entry = { t: startedAt.toISOString(), sites: {}, bridges: {}, errors: [] };
  const key = SPEED_LOG_PREFIX + harareDate(startedAt);
  const day = (await env.STATE.get(key, "json")) ?? { date: harareDate(startedAt), sns: {}, entries: [] };

  const blockerState = await env.STATE.get(BLOCKER_STATE_KEY, "json");
  const ruijie = new RuijieConsole({
    user: requiredEnv(env, "RUIJIE_WEB_USER"),
    password: requiredEnv(env, "RUIJIE_WEB_PASSWORD"),
    baseUrl: env.RUIJIE_API_BASE_URL,
    fetchImpl: budget.fetch,
  });
  try {
    if (!blockerState?.session?.cookies) throw new Error("No console session from the blocker yet.");
    ruijie.importCookies(blockerState.session.cookies);
    await ruijie.ensureSession();
  } catch (error) {
    entry.errors.push(`Skipped: ${error.message}`);
    return finish(env, key, day, entry, budget);
  }

  const online = ruijie.sites.filter((site) => site.online);
  for (const site of ruijie.sites.filter((s) => !s.online)) entry.sites[site.name] = { online: false };

  await Promise.all(online.map(async (site) => {
    const row = (entry.sites[site.name] = { online: true });
    try {
      let sn = day.sns[site.name];
      if (!sn) {
        const list = await ruijie.api("/maint/devices/list?page=1&per_page=10", { method: "POST", params: { groupId: site.groupId, commonType: "AP" } });
        sn = list.deviceList?.find((device) => device.commonType === "AP")?.serialNumber;
        if (!sn) throw new Error("no AP found");
        day.sns[site.name] = sn;
      }
      const ping = async (ip) => {
        const result = await ruijie.api(`/maint/device/${sn}/ping`, { method: "POST", params: { sn, ip } });
        return parsePing(result.content);
      };
      const nowMs = startedAt.getTime();
      const [p1, p2, local, flow, channels, clients] = await Promise.all([
        ping(SPEED_RULES.targets.internet1),
        ping(SPEED_RULES.targets.internet2),
        ping(SPEED_RULES.targets.local),
        ruijie.api("/flow/show", { method: "POST", module: "logbiz", params: { buildingId: site.groupId, startDate: nowMs - 60 * 60_000, endDate: nowMs, type: "day" } }),
        ruijie.api(`/chnluti/device/current?sn=${sn}`, { module: "logbiz" }),
        ruijie.api(`/network/current/user/global/page?group_id=${site.groupId}&page_index=1&page_size=200&keyword=&connect_type=&authMac=false&linked_device=${sn}&sta_label=`, { module: "logbiz" }),
      ]);
      const internet = [p1, p2].filter((p) => p.loss != null);
      const avgs = internet.map((p) => p.avg).filter((value) => value != null);
      row.ms = avgs.length ? round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null;
      row.maxMs = avgs.length ? Math.max(...internet.map((p) => p.max ?? 0)) : null;
      row.loss = internet.length ? Math.round(internet.reduce((a, p) => a + p.loss, 0) / internet.length) : null;
      row.localMs = local.avg;
      row.localLoss = local.loss;
      // Latest 10-minute bucket Ruijie has filled in (it lags 10-20 minutes).
      const buckets = (flow.list ?? []).filter((b) => b.timeStamp <= nowMs - 20 * 60_000 || b.rxBytes > 0);
      const last = buckets.at(-1);
      if (last) {
        row.downMbps = last.rxRate;
        row.upMbps = last.txRate;
        row.bucket = last.timeString;
      }
      for (const radio of channels.list ?? []) row[radio.band === "5G" ? "ch5" : "ch24"] = radio.utilization;
      const rssi = (clients.list ?? []).map((client) => client.rssi).filter(Number.isFinite);
      row.clients = clients.list?.length ?? 0;
      row.weak = rssi.filter((value) => value < SPEED_RULES.weakRssi).length;
      row.veryWeak = rssi.filter((value) => value < SPEED_RULES.veryWeakRssi).length;
      row.rssi = median(rssi);
    } catch (error) {
      row.error = error.message;
      entry.errors.push(`${site.name}: ${error.message}`);
    }
  }));

  for (const bridge of SPEED_RULES.bridges) {
    try {
      const result = await ruijie.api(`/est/basic/bridge/quality/${bridge.groupId}?sn=${bridge.sn}`);
      const pairs = (result.data ?? []).flatMap((item) => item.list_pair ?? []);
      const linked = pairs.find((pair) => pair.rssi) ?? pairs[0];
      entry.bridges[bridge.name] = linked
        ? { rssi: Number(linked.rssi) || null, noise: Number(linked.channf) || null, txAvg: Number(linked.tx_speed_a) || null, rxAvg: Number(linked.rx_speed_a) || null, ping: linked.pingTime || null }
        : { linked: false };
    } catch (error) {
      entry.errors.push(`${bridge.name}: ${error.message}`);
    }
  }

  return finish(env, key, day, entry, budget);
}

async function finish(env, key, day, entry, budget) {
  entry.requests = budget.used;
  day.entries.push(entry);
  await env.STATE.put(key, JSON.stringify(day), { expirationTtl: SPEED_RULES.keepDays * 86400 });
  console.log(`Speed log: ${Object.keys(entry.sites).length} site(s), ${entry.errors.length} error(s), ${budget.used} requests.`);
  return entry;
}

// Per-site summary of one day's entries, for GET /speed.
export function summariseDay(day) {
  const sites = {};
  for (const entry of day?.entries ?? []) {
    for (const [name, row] of Object.entries(entry.sites)) {
      const s = (sites[name] ??= { checks: 0, offline: 0, ms: [], loss: [], localMs: [], down: [] });
      s.checks += 1;
      if (!row.online) { s.offline += 1; continue; }
      if (row.ms != null) s.ms.push(row.ms);
      if (row.loss != null) s.loss.push(row.loss);
      if (row.localMs != null) s.localMs.push(row.localMs);
      if (row.downMbps != null) s.down.push(row.downMbps);
    }
  }
  const pct = (values, p) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null;
  };
  return Object.fromEntries(Object.entries(sites).map(([name, s]) => [name, {
    checks: s.checks,
    offline: s.offline,
    medianMs: pct(s.ms, 0.5),
    worstTenthMs: pct(s.ms, 0.9),
    avgLossPct: s.loss.length ? round(s.loss.reduce((a, b) => a + b, 0) / s.loss.length) : null,
    checksWithLoss: s.loss.filter((value) => value > 0).length,
    medianLocalMs: pct(s.localMs, 0.5),
    peakDownMbps: s.down.length ? Math.max(...s.down) : null,
  }]));
}
