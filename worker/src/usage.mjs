import { formatError } from "./shared.mjs";
import { WEEK_MINUTES, WEEK_PACKAGE } from "./outage.mjs";

// Usage-hour vouchers. Ruijie only counts clock time from first sign-in, so the
// Worker counts the time a voucher is actually in use: every blocker run (5 min)
// adds the time since the last run to each voucher that has a device signed in
// on the portal and connected to the Wi-Fi right now. Once a voucher reaches its
// hours plus 1 hour of grace, it is disabled in Ruijie (staff can re-enable it in
// the console) and its devices are kicked off the portal.
//
// Time: only packages listed in USAGE_HOURS are metered (staff, vendor and
// weekly packages are left alone), and only once their Ruijie package gives
// more time than the hours sold (the package's clock limit is then a safety
// net). Until then Ruijie's own clock ends them, as before.
// Data: every sold QikNet voucher whose package has a data cap is ended once
// its devices have used that much (Ruijie doesn't enforce the cap itself).
// The meter keeps minutes, MB and devices per voucher in state.usage.

export const USAGE_RULES = {
  graceMinutes: 60,
  // Longest gap between runs counted as use; a longer gap (Worker or console
  // outage) is counted as one normal run so customers aren't charged for it.
  maxGapMinutes: 10,
  normalGapMinutes: 5,
  maxUsedUpPerRun: 4,
  // Meter entries not seen in use for this long are dropped. Must be longer
  // than the Ruijie clock limit (3 days since 2026-12-12), or a voucher could
  // start again from zero.
  forgetAfterHours: 4 * 24,
  doneMemoryDays: 8,
};

export const DEFAULT_USAGE_HOURS = "QikNetDailyVoucher2hrs=2, QikNetDailyVoucher6hrs=6, QikNetDailyVoucher=24, QikNetUsage2hrs=2, QikNetUsage6hrs=6, QikNetUsageDay=24";

// "QikNetDailyVoucher2hrs=2, ..." -> { qiknetdailyvoucher2hrs: 2, ... }
export function parseUsageHours(text = DEFAULT_USAGE_HOURS) {
  const hours = {};
  for (const item of String(text ?? "").split(",")) {
    const [name, value] = item.split("=").map((part) => part.trim());
    if (name && Number(value) > 0) hours[name.toLowerCase()] = Number(value);
  }
  return hours;
}

// Hours of use a voucher is sold with (time is logged for these), or null.
export function soldHours(voucher, usageHours) {
  if (!voucher || voucher.disabled) return null;
  return usageHours[String(voucher.pkg ?? "").toLowerCase()] ?? null;
}

// Hours of use after which a voucher is cut off, or null when its time is
// only logged (its package still runs on the clock).
export function meteredHours(voucher, usageHours) {
  if (!voucher || voucher.disabled) return null;
  const hours = usageHours[String(voucher.pkg ?? "").toLowerCase()];
  if (!hours) return null;
  // Still a clock voucher (the package hasn't been switched over yet).
  if (!(voucher.timePeriod > hours * 60)) return null;
  return hours;
}

// Data cap in MB set on the voucher's Ruijie package (sold QikNet packages
// only), or null. Ruijie doesn't enforce it on these APs, so the Worker does.
export function dataCapMb(voucher) {
  if (!voucher || voucher.disabled || !/^qiknet/i.test(String(voucher.pkg ?? ""))) return null;
  return voucher.quotaMb > 0 ? voucher.quotaMb : null;
}

// Adds this run's time and data to the vouchers in use and returns those now
// used up. seen: Map code -> { records } of sign-ins online on the portal and
// connected right now, each with its device's data counter (bytes) and when
// that Wi-Fi connection started (connectedAt).
export function meterUsage(state, { vouchers, seen, usageHours, now }) {
  const usage = (state.usage ??= { v: {}, done: {} });
  const nowMs = now.getTime();
  const gap = usage.lastAt
    ? Math.min(Math.max((nowMs - Date.parse(usage.lastAt)) / 60_000, 0), USAGE_RULES.maxGapMinutes)
    : USAGE_RULES.normalGapMinutes;
  const minutes = gap >= USAGE_RULES.maxGapMinutes ? USAGE_RULES.normalGapMinutes : gap;
  usage.lastAt = now.toISOString();
  // Data counts from the first data release started some vouchers at zero by
  // mistake: count every device's current connection again.
  if (usage.dataVersion !== 2) {
    for (const entry of Object.values(usage.v)) Object.assign(entry, { d: {}, mb: 0 });
    usage.dataVersion = 2;
  }
  const usedUp = [];
  for (const [code, observation] of seen) {
    const voucher = vouchers.get(code);
    const hours = soldHours(voucher, usageHours);
    const cutOffHours = meteredHours(voucher, usageHours);
    const cap = dataCapMb(voucher);
    const weekly = Boolean(voucher && !voucher.disabled && WEEK_PACKAGE.test(voucher.pkg ?? ""));
    if ((!hours && !cap && !weekly) || usage.done[code]) continue;
    let entry = usage.v[code];
    if (!entry) {
      // Vouchers signed in before metering started were sold on clock time:
      // their clock minutes so far count as used. (Switching the package's
      // clock limit to 1.5 days revives vouchers that had already run out;
      // they are ended the first time they are used.)
      usage.since ??= now.toISOString();
      const seed = cutOffHours && voucher.loginTime && voucher.loginTime < Date.parse(usage.since) ? voucher.usedTime : 0;
      entry = usage.v[code] = { m: seed, mb: 0, s: voucher.site, d: {} };
    }
    entry.h = hours ?? undefined;
    entry.q = cap ?? undefined;
    entry.d ??= {};
    entry.mb ??= 0;
    if (hours) entry.m = Math.round((entry.m + minutes) * 10) / 10;
    // Data: each device's counter covers its current Wi-Fi connection, so add
    // what it grew by since the last run, or all of it on a new connection.
    for (const record of observation.records) {
      const before = entry.d[record.mac];
      const sameConnection = before && before.t === record.connectedAt && record.bytes >= before.b;
      // A connection another voucher was used on first carries that
      // voucher's data: start counting from now.
      const added = sameConnection ? record.bytes - before.b : record.sharedConnection ? 0 : record.bytes;
      entry.mb = Math.round((entry.mb + added / 1_048_576) * 10) / 10;
      entry.d[record.mac] = { b: record.bytes, t: record.connectedAt, site: record.site };
    }
    entry.at = now.toISOString();
    entry.s = voucher.site;
    // Weekly payback vouchers: 7 days on the clock, not counting outages.
    const weekClock = weekly && voucher.loginTime ? (nowMs - voucher.loginTime) / 60_000 - (entry.paused ?? 0) : 0;
    const timeUp = (cutOffHours && entry.m >= cutOffHours * 60 + USAGE_RULES.graceMinutes) || (weekly && weekClock >= WEEK_MINUTES + USAGE_RULES.graceMinutes);
    const dataUp = cap && entry.mb >= cap;
    if (timeUp || dataUp) usedUp.push({ code, voucher, entry, records: observation.records, reason: timeUp ? "time" : "data" });
  }
  const forgetBefore = nowMs - USAGE_RULES.forgetAfterHours * 3_600_000;
  // Weekly payback vouchers keep their outage time for the package's 14 days.
  const forgetWeeklyBefore = nowMs - 15 * 86_400_000;
  for (const [code, entry] of Object.entries(usage.v)) {
    if (Date.parse(entry.at) < (entry.paused != null ? forgetWeeklyBefore : forgetBefore)) delete usage.v[code];
  }
  const doneBefore = nowMs - USAGE_RULES.doneMemoryDays * 86_400_000;
  for (const [code, done] of Object.entries(usage.done)) if (Date.parse(done.at) < doneBefore) delete usage.done[code];
  return usedUp;
}

// Disables used-up vouchers and kicks their devices off the portal.
export async function endUsedUp(ruijie, usedUp, { state, live, report, budget, now }) {
  const results = (report.usedUp ??= []);
  for (const { code, voucher, entry, records, reason } of usedUp.slice(0, USAGE_RULES.maxUsedUpPerRun)) {
    const item = { code, site: voucher.site, pkg: voucher.pkg, reason, hours: entry.h, usedMinutes: Math.round(entry.m), capMb: entry.q, usedMb: Math.round(entry.mb), devices: Object.keys(entry.d ?? {}).length };
    if (!live) {
      results.push({ ...item, dryRun: true });
      continue;
    }
    if (budget.remaining() < 5 + records.length) break;
    try {
      // The console's disable call is a toggle: only call it while the voucher
      // shows as enabled (checked when the list was read this run).
      const result = await ruijie.api("/intlSamVoucher/voucher/disableChanges", {
        method: "POST",
        querys: { groupId: voucher.groupId },
        params: { recordList: [voucher.uuid] },
      });
      if (result.code !== 0 || (result.voucherData && result.voucherData.code)) throw new Error(result.msg ?? result.voucherData?.msg ?? `code ${result.code}`);
    } catch (error) {
      report.errors.push({ site: voucher.site, message: `Disable voucher ${code} failed: ${formatError(error)}` });
      continue;
    }
    state.usage.done[code] = { at: now.toISOString(), site: voucher.site, reason, m: Math.round(entry.m), h: entry.h, mb: Math.round(entry.mb), q: entry.q, devices: Object.keys(entry.d ?? {}).length };
    delete state.usage.v[code];
    item.kicked = 0;
    for (const record of records) {
      try {
        const kick = await ruijie.api("/samTransfer/kick/user/offline", {
          method: "POST",
          params: { group_id: record.groupId, account: record.account, auth_type: record.authType, mac: record.userMac, id: record.id },
        });
        if (kick.code !== 0) throw new Error(kick.msg ?? `code ${kick.code}`);
        item.kicked += 1;
      } catch (error) {
        report.errors.push({ site: record.site, message: `Kick after voucher ${code} was used up failed: ${formatError(error)}` });
      }
    }
    results.push(item);
  }
}

// When a voucher this job disabled stopped being paid for, so the blocker's
// grace period counts from then.
export function usedUpExpiry(state, code) {
  const done = state.usage?.done?.[code];
  return done ? Date.parse(done.at) : null;
}
