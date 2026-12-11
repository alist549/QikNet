import { formatError } from "./shared.mjs";

// Usage-hour vouchers. Ruijie only counts clock time from first sign-in, so the
// Worker counts the time a voucher is actually in use: every blocker run (5 min)
// adds the time since the last run to each voucher that has a device signed in
// on the portal and connected to the Wi-Fi right now. Once a voucher reaches its
// hours plus a grace period, it is disabled in Ruijie (staff can re-enable it in
// the console) and its devices are kicked off the portal.
//
// Only packages listed in USAGE_HOURS are metered (staff, vendor and weekly
// packages are left alone), and only once their Ruijie package gives more time
// than the hours sold (the package's clock limit is then just a safety net).
// Until then Ruijie's own clock ends them, as before.

export const USAGE_RULES = {
  graceMinutes: 30,
  // Longest gap between runs counted as use; a longer gap (Worker or console
  // outage) is counted as one normal run so customers aren't charged for it.
  maxGapMinutes: 10,
  normalGapMinutes: 5,
  maxUsedUpPerRun: 4,
  // Meter entries not seen in use for this long are dropped (Ruijie's clock
  // limit has ended the voucher by then).
  forgetAfterHours: 72,
  doneMemoryDays: 8,
};

export const DEFAULT_USAGE_HOURS = "QikNetDailyVoucher2hrs=2, QikNetDailyVoucher6hrs=6, QikNetDailyVoucher=24";

// "QikNetDailyVoucher2hrs=2, ..." -> { qiknetdailyvoucher2hrs: 2, ... }
export function parseUsageHours(text = DEFAULT_USAGE_HOURS) {
  const hours = {};
  for (const item of String(text ?? "").split(",")) {
    const [name, value] = item.split("=").map((part) => part.trim());
    if (name && Number(value) > 0) hours[name.toLowerCase()] = Number(value);
  }
  return hours;
}

// Hours of use a voucher is sold with, or null when it isn't metered.
export function meteredHours(voucher, usageHours) {
  if (!voucher || voucher.disabled) return null;
  const hours = usageHours[String(voucher.pkg ?? "").toLowerCase()];
  if (!hours) return null;
  // Still a clock voucher (the package hasn't been switched over yet).
  if (!(voucher.timePeriod > hours * 60)) return null;
  return hours;
}

// Adds this run's time to the vouchers in use and returns those now used up.
// seen: Map code -> { records: [{ ...authRecord, groupId, site }] } of sign-ins
// that are online on the portal and connected right now.
export function meterUsage(state, { vouchers, seen, usageHours, now }) {
  const usage = (state.usage ??= { v: {}, done: {} });
  const nowMs = now.getTime();
  const gap = usage.lastAt
    ? Math.min(Math.max((nowMs - Date.parse(usage.lastAt)) / 60_000, 0), USAGE_RULES.maxGapMinutes)
    : USAGE_RULES.normalGapMinutes;
  const minutes = gap >= USAGE_RULES.maxGapMinutes ? USAGE_RULES.normalGapMinutes : gap;
  usage.lastAt = now.toISOString();
  const usedUp = [];
  for (const [code, observation] of seen) {
    const voucher = vouchers.get(code);
    const hours = meteredHours(voucher, usageHours);
    if (!hours || usage.done[code]) continue;
    // Vouchers signed in before metering started were sold on clock time:
    // their clock minutes so far count as used. (Switching the package's clock
    // limit to 1.5 days revives vouchers that had already run out; they are
    // ended the first time they are used.)
    usage.since ??= now.toISOString();
    const seed = voucher.loginTime && voucher.loginTime < Date.parse(usage.since) ? voucher.usedTime : 0;
    const entry = (usage.v[code] ??= { m: seed, h: hours, s: voucher.site });
    entry.m = Math.round((entry.m + minutes) * 10) / 10;
    entry.at = now.toISOString();
    if (entry.m >= hours * 60 + USAGE_RULES.graceMinutes) usedUp.push({ code, voucher, entry, records: observation.records });
  }
  const forgetBefore = nowMs - USAGE_RULES.forgetAfterHours * 3_600_000;
  for (const [code, entry] of Object.entries(usage.v)) if (Date.parse(entry.at) < forgetBefore) delete usage.v[code];
  const doneBefore = nowMs - USAGE_RULES.doneMemoryDays * 86_400_000;
  for (const [code, done] of Object.entries(usage.done)) if (Date.parse(done.at) < doneBefore) delete usage.done[code];
  return usedUp;
}

// Disables used-up vouchers and kicks their devices off the portal.
export async function endUsedUp(ruijie, usedUp, { state, live, report, budget, now }) {
  const results = (report.usedUp ??= []);
  for (const { code, voucher, entry, records } of usedUp.slice(0, USAGE_RULES.maxUsedUpPerRun)) {
    const item = { code, site: voucher.site, pkg: voucher.pkg, hours: entry.h, usedMinutes: Math.round(entry.m), devices: records.length };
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
    state.usage.done[code] = { at: now.toISOString(), site: voucher.site, m: Math.round(entry.m), h: entry.h };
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
