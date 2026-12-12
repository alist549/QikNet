import { formatError } from "./shared.mjs";

// Outage payback. Sold vouchers run on the clock, so time keeps ticking while
// an AP (or its internet link) is down. When a site's AP has been offline for
// two runs in a row (5-10 minutes), every clock voucher used at that site in
// the hour before is moved to the matching QikNetUsage package (3-day clock,
// metered by hours of use). Its meter starts at the clock minutes it had used
// before the outage, so the customer keeps all the time they had left and the
// downtime isn't charged. Data caps carry on as normal.

export const OUTAGE_RULES = {
  confirmRuns: 2,
  // Vouchers seen at the site this long before the outage count as affected.
  recentMinutes: 60,
  maxPaybacksPerRun: 10,
  packageCacheHours: 12,
  logDays: 8,
};

export const PAYBACK_PACKAGES = {
  qiknetdailyvoucher2hrs: "QikNetUsage2hrs",
  qiknetdailyvoucher6hrs: "QikNetUsage6hrs",
  qiknetdailyvoucher: "QikNetUsageDay",
  qiknetweeklyvoucher: "QikNetUsageWeek",
};

// Weekly vouchers keep their 7 days on the clock, but outage time is added
// back: QikNetUsageWeek has a 14-day clock limit and the meter ends the
// voucher once 7 days of clock time, minus outages, have passed.
export const WEEK_PACKAGE = /^qiknetusageweek$/i;
export const WEEK_MINUTES = 7 * 24 * 60;

// Keeps, per site, which vouchers were in use there recently, and tracks AP
// outages. Returns the outages that were confirmed this run and still have
// vouchers waiting for payback.
export function trackOutages(state, { sites, seen, now }) {
  const usage = (state.usage ??= { v: {}, done: {} });
  const recent = (usage.siteSeen ??= {});
  const outages = (usage.outages ??= {});
  const log = (usage.outageLog ??= []);
  const nowIso = now.toISOString();
  const recentAfter = now.getTime() - OUTAGE_RULES.recentMinutes * 60_000;

  for (const [code, observation] of seen) {
    for (const record of observation.records) {
      const site = (recent[record.groupId] ??= { codes: {} });
      site.codes[code] = nowIso;
    }
  }
  const pending = [];
  for (const site of sites) {
    const key = String(site.groupId);
    const seenHere = (recent[key] ??= { codes: {} });
    if (site.online) {
      seenHere.lastOnlineAt = nowIso;
      for (const [code, at] of Object.entries(seenHere.codes)) if (Date.parse(at) < recentAfter) delete seenHere.codes[code];
      const outage = outages[key];
      if (outage) {
        // Weekly vouchers paid back for this outage get its length added back.
        const minutes = Math.round((now.getTime() - Date.parse(outage.since)) / 60_000);
        for (const code of outage.weekly ?? []) {
          const entry = usage.v[code];
          if (entry) entry.paused = (entry.paused ?? 0) + minutes;
        }
        if (outage.confirmed) {
          log.push({ site: site.name, since: outage.since, until: nowIso, minutes: Math.round((now.getTime() - Date.parse(outage.since)) / 60_000), paidBack: outage.paidBack ?? 0 });
        }
        delete outages[key];
      }
      continue;
    }
    const outage = (outages[key] ??= { site: site.name, since: seenHere.lastOnlineAt ?? nowIso, runs: 0 });
    outage.runs += 1;
    if (outage.runs === OUTAGE_RULES.confirmRuns) {
      outage.confirmed = true;
      const affectedAfter = Date.parse(outage.since) - OUTAGE_RULES.recentMinutes * 60_000;
      outage.waiting = Object.entries(seenHere.codes).filter(([, at]) => Date.parse(at) >= affectedAfter).map(([code]) => code);
    }
    if (outage.waiting?.length) pending.push({ key, outage });
  }
  const keepAfter = now.getTime() - OUTAGE_RULES.logDays * 86_400_000;
  usage.outageLog = log.filter((entry) => Date.parse(entry.until) >= keepAfter).slice(-50);
  return pending;
}

// The voucher's clock package, if outage payback applies to it.
export function paybackPackage(voucher) {
  if (!voucher || voucher.disabled) return null;
  return PAYBACK_PACKAGES[String(voucher.pkg ?? "").toLowerCase()] ?? null;
}

// Moves the affected clock vouchers to usage packages.
export async function payBack(ruijie, pending, { state, vouchers, live, report, budget, now }) {
  const results = (report.paidBack ??= []);
  let done = 0;
  for (const { outage } of pending) {
    const still = [];
    for (const code of outage.waiting) {
      const voucher = vouchers.get(code);
      // Already a payback weekly voucher: only this outage's time is added back.
      if (voucher && !voucher.disabled && WEEK_PACKAGE.test(voucher.pkg ?? "")) {
        outage.weekly = [...new Set([...(outage.weekly ?? []), code])];
        continue;
      }
      const target = paybackPackage(voucher);
      // Not a clock voucher any more (already usage hours, weekly, staff, used up or gone).
      if (!target || state.usage.done[code]) continue;
      if (done >= OUTAGE_RULES.maxPaybacksPerRun || budget.remaining() < 8) {
        still.push(code);
        continue;
      }
      done += 1;
      const usedBeforeOutage = Math.max(0, Math.round((Date.parse(outage.since) - (voucher.loginTime ?? Date.parse(outage.since))) / 60_000));
      const item = { code, outageSite: outage.site, voucherSite: voucher.site, from: voucher.pkg, to: target, usedBeforeOutage };
      if (!live) {
        results.push({ ...item, dryRun: true });
        continue;
      }
      try {
        const pkg = await packageFor(ruijie, state, voucher.groupId, target, now);
        const result = await ruijie.api("/intlSamVoucher/voucher/update", {
          method: "POST",
          querys: { tenantId: voucher.raw?.tenantId, groupId: voucher.groupId, group_id: voucher.groupId },
          params: { ...voucher.raw, userGroupId: String(pkg.id), profileId: pkg.authProfileId, groupId: voucher.groupId },
        });
        if (result.code !== 0 || (result.voucherData && result.voucherData.code)) throw new Error(result.msg ?? result.voucherData?.msg ?? `code ${result.code}`);
      } catch (error) {
        report.errors.push({ site: voucher.site, message: `Outage payback for ${code} failed: ${formatError(error)}` });
        still.push(code);
        continue;
      }
      // The meter carries on from the clock minutes used before the outage.
      const entry = (state.usage.v[code] ??= { m: 0, mb: 0, d: {}, s: voucher.site });
      Object.assign(entry, { at: now.toISOString(), payback: { site: outage.site, at: now.toISOString() } });
      if (target === "QikNetUsageWeek") {
        entry.paused = entry.paused ?? 0;
        outage.weekly = [...new Set([...(outage.weekly ?? []), code])];
      } else {
        entry.m = usedBeforeOutage;
      }
      outage.paidBack = (outage.paidBack ?? 0) + 1;
      results.push(item);
    }
    outage.waiting = still;
  }
}

async function packageFor(ruijie, state, groupId, name, now) {
  const cache = (state.usage.packages ??= {});
  let entry = cache[groupId];
  if (!entry || now.getTime() - Date.parse(entry.at) > OUTAGE_RULES.packageCacheHours * 3_600_000) {
    const result = await ruijie.api(`/intl/usergroup/list/${groupId}`, { querys: { pageIndex: 0, pageSize: 100 } });
    if (result.code !== 0 || !Array.isArray(result.data)) throw new Error(`Package list failed: ${result.msg ?? "no data"}`);
    entry = cache[groupId] = {
      at: now.toISOString(),
      list: result.data.filter((pkg) => /^QikNetUsage/i.test(pkg.userGroupName)).map((pkg) => ({ id: pkg.id, name: pkg.userGroupName, authProfileId: pkg.authProfileId })),
    };
  }
  const pkg = entry.list.find((item) => item.name === name);
  if (!pkg) throw new Error(`No ${name} package on this site.`);
  return pkg;
}
