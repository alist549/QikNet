import assert from "node:assert/strict";
import test from "node:test";
import { payBack, paybackPackage, trackOutages } from "../src/outage.mjs";

const at = (min) => new Date(Date.parse("2026-12-12T10:00:00Z") + min * 60_000);
const seenAt = (groupId, ...codes) => new Map(codes.map((code) => [code, { records: [{ groupId }] }]));
const unitN = (online) => ({ groupId: 1, name: "Unit N", online });

test("an outage is confirmed on the second offline run and lists vouchers used there in the hour before", () => {
  const state = {};
  trackOutages(state, { sites: [unitN(true)], seen: seenAt(1, "old111"), now: at(0) });
  trackOutages(state, { sites: [unitN(true)], seen: seenAt(1, "aaa111", "bbb222"), now: at(70) });
  assert.equal(trackOutages(state, { sites: [unitN(false)], seen: new Map(), now: at(75) }).length, 0, "one offline run is not an outage");
  const pending = trackOutages(state, { sites: [unitN(false)], seen: new Map(), now: at(80) });
  assert.equal(pending.length, 1);
  assert.equal(pending[0].outage.since, at(70).toISOString());
  assert.deepEqual(pending[0].outage.waiting.sort(), ["aaa111", "bbb222"]);
});

test("a short blip is forgotten and the end of a real outage is logged", () => {
  const state = {};
  trackOutages(state, { sites: [unitN(true)], seen: seenAt(1, "aaa111"), now: at(0) });
  trackOutages(state, { sites: [unitN(false)], seen: new Map(), now: at(5) });
  trackOutages(state, { sites: [unitN(true)], seen: new Map(), now: at(10) });
  assert.deepEqual(state.usage.outages, {});
  assert.equal(state.usage.outageLog.length, 0);
  trackOutages(state, { sites: [unitN(false)], seen: new Map(), now: at(15) });
  trackOutages(state, { sites: [unitN(false)], seen: new Map(), now: at(20) });
  trackOutages(state, { sites: [unitN(true)], seen: new Map(), now: at(60) });
  assert.equal(state.usage.outageLog[0].minutes, 50);
});

test("only clock 2h, 6h and Full Day vouchers are paid back", () => {
  assert.equal(paybackPackage({ pkg: "QikNetDailyVoucher2hrs" }), "QikNetUsage2hrs");
  assert.equal(paybackPackage({ pkg: "QikNetDailyVoucher" }), "QikNetUsageDay");
  assert.equal(paybackPackage({ pkg: "QikNetUsage6hrs" }), null);
  assert.equal(paybackPackage({ pkg: "QikNetWeeklyVoucher" }), null);
  assert.equal(paybackPackage({ pkg: "STAFF" }), null);
  assert.equal(paybackPackage({ pkg: "QikNetDailyVoucher6hrs", disabled: true }), null);
});

test("payback moves the voucher and starts its meter at the clock time used before the outage", async () => {
  const calls = [];
  const ruijie = {
    api: async (api, init) => {
      calls.push({ api, init });
      if (api.startsWith("/intl/usergroup/list")) return { code: 0, data: [{ id: 9, userGroupName: "QikNetUsage2hrs", authProfileId: "p9" }] };
      return { code: 0, voucherData: { code: 0 } };
    },
  };
  const state = { usage: { v: {}, done: {} } };
  const voucher = { site: "Unit L", groupId: 5, pkg: "QikNetDailyVoucher2hrs", loginTime: at(0).getTime(), raw: { uuid: "u1", tenantId: "t" } };
  const outage = { site: "Unit N", since: at(45).toISOString(), waiting: ["aaa111", "zzz999"] };
  const report = { errors: [] };
  await payBack(ruijie, [{ outage }], { state, vouchers: new Map([["aaa111", voucher]]), live: true, report, budget: { remaining: () => 40 }, now: at(60) });
  assert.deepEqual(calls.map((c) => c.api), ["/intl/usergroup/list/5", "/intlSamVoucher/voucher/update"]);
  assert.equal(calls[1].init.params.userGroupId, "9");
  assert.equal(calls[1].init.params.uuid, "u1");
  assert.equal(state.usage.v.aaa111.m, 45);
  assert.equal(report.paidBack.length, 1);
  assert.deepEqual(outage.waiting, []);
});
