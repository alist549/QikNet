import assert from "node:assert/strict";
import test from "node:test";
import { endUsedUp, meterUsage, meteredHours, parseUsageHours, USAGE_RULES } from "../src/usage.mjs";
import { isPaidRecord, noteInUse } from "../src/blocker.mjs";

const hours = parseUsageHours();
const voucher = (extra = {}) => ({ site: "Unit L", groupId: 1, pkg: "QikNetDailyVoucher2hrs", status: 2, timePeriod: 2160, usedTime: 0, uuid: "u1", disabled: false, ...extra });
const seenFor = (code, bytes = 0, connectedAt = 1) => new Map([[code, { records: [{ account: code, authType: "15", userMac: "aaaa.bbbb.cccc", mac: "aaaabbbbcccc", id: 7, groupId: 1, site: "Unit L", bytes, connectedAt }] }]]);
const MB = 1_048_576;

test("only 2h, 6h and Full Day packages switched to a longer clock limit are metered", () => {
  assert.equal(meteredHours(voucher(), hours), 2);
  assert.equal(meteredHours(voucher({ pkg: "QikNetDailyVoucher", timePeriod: 2160 }), hours), 24);
  assert.equal(meteredHours(voucher({ timePeriod: 120 }), hours), null, "still a clock voucher");
  assert.equal(meteredHours(voucher({ pkg: "QikNetWeeklyVoucher", timePeriod: 10080 }), hours), null);
  assert.equal(meteredHours(voucher({ pkg: "STAFF", timePeriod: 0 }), hours), null);
  assert.equal(meteredHours(voucher({ pkg: "AgentUnlimited", timePeriod: 0 }), hours), null);
  assert.equal(meteredHours(voucher({ disabled: true }), hours), null);
});

test("time is only counted while in use, and a used-up voucher is reported after hours + 1 hour grace", () => {
  const state = {};
  const vouchers = new Map([["abc123", voucher({ loginTime: Date.parse("2026-12-12T08:00:00Z") })]]);
  let t = Date.parse("2026-12-12T08:00:00Z");
  let usedUp = [];
  // 36 five-minute runs in use = 3 hours = 2 hours + 1 hour grace.
  for (let run = 0; run < 36; run += 1) {
    t += 5 * 60_000;
    usedUp = meterUsage(state, { vouchers, seen: seenFor("abc123"), usageHours: hours, now: new Date(t) });
    if (run < 35) assert.equal(usedUp.length, 0, `run ${run}`);
  }
  assert.equal(state.usage.v.abc123.m, 180);
  assert.equal(usedUp.length, 1);
  assert.equal(usedUp[0].code, "abc123");
});

test("not in use means not counted; long gaps between runs count as one normal run", () => {
  const state = {};
  const vouchers = new Map([["abc123", voucher({ loginTime: Date.parse("2026-12-12T08:00:00Z") })]]);
  meterUsage(state, { vouchers, seen: seenFor("abc123"), usageHours: hours, now: new Date("2026-12-12T08:05:00Z") });
  meterUsage(state, { vouchers, seen: new Map(), usageHours: hours, now: new Date("2026-12-12T08:10:00Z") });
  meterUsage(state, { vouchers, seen: seenFor("abc123"), usageHours: hours, now: new Date("2026-12-12T09:10:00Z") });
  assert.equal(state.usage.v.abc123.m, 2 * USAGE_RULES.normalGapMinutes);
});

test("vouchers already running when metering starts carry their clock time", () => {
  const state = {};
  const vouchers = new Map([["old111", voucher({ loginTime: Date.parse("2026-12-12T07:00:00Z"), usedTime: 60 })]]);
  meterUsage(state, { vouchers, seen: seenFor("old111"), usageHours: hours, now: new Date("2026-12-12T08:00:00Z") });
  assert.equal(state.usage.v.old111.m, 65);
  // One that had already run out on the clock is used up the first time it is seen.
  vouchers.set("gone22", voucher({ loginTime: Date.parse("2026-12-12T03:00:00Z"), usedTime: 300 }));
  const usedUp = meterUsage(state, { vouchers, seen: seenFor("gone22"), usageHours: hours, now: new Date("2026-12-12T08:05:00Z") });
  assert.deepEqual(usedUp.map((u) => u.code), ["gone22"]);
});

test("a used-up voucher is disabled once and its devices kicked; dry runs change nothing", async () => {
  const calls = [];
  const ruijie = { api: async (api, init) => { calls.push({ api, init }); return { code: 0 }; } };
  const state = { usage: { v: { abc123: { m: 151, h: 2, s: "Unit L" } }, done: {} } };
  const v = voucher();
  const item = { code: "abc123", voucher: v, entry: state.usage.v.abc123, records: seenFor("abc123").get("abc123").records };
  const budget = { remaining: () => 40 };
  const now = new Date("2026-12-12T10:00:00Z");

  const dry = { errors: [] };
  await endUsedUp(ruijie, [item], { state, live: false, report: dry, budget, now });
  assert.equal(calls.length, 0);
  assert.equal(dry.usedUp[0].dryRun, true);

  const report = { errors: [] };
  await endUsedUp(ruijie, [item], { state, live: true, report, budget, now });
  assert.deepEqual(calls.map((c) => c.api), ["/intlSamVoucher/voucher/disableChanges", "/samTransfer/kick/user/offline"]);
  assert.deepEqual(calls[0].init.params, { recordList: ["u1"] });
  assert.ok(state.usage.done.abc123);
  assert.equal(state.usage.v.abc123, undefined);
  assert.equal(report.usedUp[0].kicked, 1);
});

test("a disabled voucher no longer counts as paid", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  const record = { account: "abc123", authType: "15" };
  assert.equal(isPaidRecord(record, new Map([["abc123", voucher()]]), now), true);
  assert.equal(isPaidRecord(record, new Map([["abc123", voucher({ disabled: true })]]), now), false);
});

test("in use means signed in on the portal and connected to the Wi-Fi now", () => {
  const seen = new Map();
  noteInUse(seen, { groupId: 1, name: "Unit L" }, [
    { account: "AAA111", authType: "15", userMac: "aaaa.bbbb.0001", onlineStatus: 1 },
    { account: "bbb222", authType: "15", userMac: "aaaa.bbbb.0002", onlineStatus: 1 },
    { account: "ccc333", authType: "15", userMac: "aaaa.bbbb.0001", onlineStatus: 0 },
    { account: "Qiknetstaff", authType: "3", userMac: "aaaa.bbbb.0001", onlineStatus: 1 },
  ], new Map([["aaaabbbb0001", { flowUpDown: 5 * MB, onlineTime: 99 }]]));
  assert.deepEqual([...seen.keys()], ["aaa111"]);
  assert.equal(seen.get("aaa111").records[0].bytes, 5 * MB);
});

test("data caps: device counters are added up across runs and reconnections", () => {
  const state = {};
  const vouchers = new Map([["dat111", voucher({ quotaMb: 3072, loginTime: Date.parse("2026-12-12T08:00:00Z") })]]);
  const at = (minute) => new Date(Date.parse("2026-12-12T08:00:00Z") + minute * 60_000);
  meterUsage(state, { vouchers, seen: seenFor("dat111", 1000 * MB, 1), usageHours: hours, now: at(5) });
  meterUsage(state, { vouchers, seen: seenFor("dat111", 1500 * MB, 1), usageHours: hours, now: at(10) });
  // Reconnected: the counter starts again from zero.
  let usedUp = meterUsage(state, { vouchers, seen: seenFor("dat111", 1000 * MB, 2), usageHours: hours, now: at(15) });
  assert.equal(state.usage.v.dat111.mb, 2500);
  assert.equal(usedUp.length, 0);
  usedUp = meterUsage(state, { vouchers, seen: seenFor("dat111", 1600 * MB, 2), usageHours: hours, now: at(20) });
  assert.deepEqual(usedUp.map((u) => [u.code, u.reason]), [["dat111", "data"]]);
});

test("data caps apply to weekly vouchers too, never to staff ones", () => {
  const state = {};
  const vouchers = new Map([
    ["week11", voucher({ pkg: "QikNetWeeklyVoucher", timePeriod: 10080, quotaMb: 20480 })],
    ["staff1", voucher({ pkg: "STAFF", timePeriod: 0, quotaMb: 100 })],
  ]);
  const seen = new Map([...seenFor("week11", 21000 * MB), ...seenFor("staff1", 21000 * MB)]);
  const usedUp = meterUsage(state, { vouchers, seen, usageHours: hours, now: new Date("2026-12-12T08:05:00Z") });
  assert.deepEqual(usedUp.map((u) => [u.code, u.reason]), [["week11", "data"]]);
  assert.equal(state.usage.v.week11.m, 0, "weekly time isn't metered");
});

test("a device that buys a new voucher without reconnecting starts from zero on it", () => {
  const state = {};
  const vouchers = new Map([["new222", voucher({ quotaMb: 3072 })]]);
  const seen = seenFor("new222", 4000 * MB, Date.parse("2026-12-12T06:00:00Z"));
  seen.get("new222").records[0].sharedConnection = true;
  const usedUp = meterUsage(state, { vouchers, seen, usageHours: hours, now: new Date("2026-12-12T08:05:00Z") });
  assert.equal(usedUp.length, 0);
  assert.equal(state.usage.v.new222.mb, 0);
});

test("a connection is shared when another voucher signed in on it first", () => {
  const seen = new Map();
  const at = (h) => Date.parse(`2026-12-12T${h}:00:00Z`);
  noteInUse(seen, { groupId: 1, name: "Unit L" }, [
    { account: "old111", authType: "15", userMac: "aaaa.bbbb.0001", onlineStatus: 0, loginTimes: at("07") },
    { account: "new222", authType: "15", userMac: "aaaa.bbbb.0001", onlineStatus: 1, loginTimes: at("09") },
    { account: "own333", authType: "15", userMac: "aaaa.bbbb.0002", onlineStatus: 1, loginTimes: at("09") },
  ], new Map([["aaaabbbb0001", { flowUpDown: 1, onlineTime: at("06") }], ["aaaabbbb0002", { flowUpDown: 1, onlineTime: at("08") }]]));
  assert.equal(seen.get("new222").records[0].sharedConnection, true);
  assert.equal(seen.get("own333").records[0].sharedConnection, false);
});

test("clock vouchers have their time logged but are never cut off for time", () => {
  const state = {};
  const vouchers = new Map([["clk111", voucher({ timePeriod: 120 })]]);
  let usedUp = [];
  for (let run = 1; run <= 40; run += 1) {
    usedUp = meterUsage(state, { vouchers, seen: seenFor("clk111"), usageHours: hours, now: new Date(Date.parse("2026-12-12T08:00:00Z") + run * 5 * 60_000) });
  }
  assert.equal(state.usage.v.clk111.m, 200);
  assert.equal(usedUp.length, 0);
});
