import test from "node:test";
import assert from "node:assert/strict";
import { describeVoucher, maskMac, normaliseCode, planName, handleLookup } from "../src/lookup.mjs";

test("codes are strict", () => {
  assert.equal(normaliseCode(" AbC123 "), "abc123");
  for (const bad of ["", "ab", "abc 12", "abc'--", "<script>", "a".repeat(13), null, { code: 1 }]) assert.equal(normaliseCode(bad), null);
});

test("MACs are masked to the last 4 characters", () => {
  assert.equal(maskMac("92e5e49b5d1a"), "•••• 5D1A");
  assert.equal(maskMac("aa:bb:cc:dd:ee:ff"), "•••• EEFF");
});

test("plan names come from the package", () => {
  assert.equal(planName("QikNetDailyVoucher2hrs"), "2 Hours");
  assert.equal(planName("QikNetDailyVoucher"), "Full Day");
  assert.equal(planName("QikNetUsageWeek"), "Weekly");
});

test("customer view has no full MACs or phone numbers", () => {
  const v = describeVoucher("abc123", { status: "2", loginTime: 1000, expiryTime: 9e12, timePeriod: 120, quota: 13312, maxClients: 1, packageName: "QikNetDailyVoucher2hrs", comment: "x 0777123456" }, "Unit N",
    { m: 30, h: 2, mb: 120.4, d: { "92e5e49b5d1a": { site: "Unit N" } }, at: "2026-12-12T00:00:00Z" }, null, 2_000_000);
  const text = JSON.stringify(v);
  assert.equal(v.status, "active");
  assert.ok(!text.includes("92e5e49b5d1a") && !text.includes("0777123456"));
  assert.equal(v.dataUsedMb, 120);
});

test("rejects other origins, bad bodies, and limits rate per IP", async () => {
  const env = { STATE: { get: async () => null } };
  const req = (origin, body, ip = "1.1.1.1") => new Request("https://x/public/voucher", { method: "POST", headers: { origin, "cf-connecting-ip": ip }, body });
  assert.equal((await handleLookup(req("https://evil.example", '{"code":"abc123"}'), env)).status, 403);
  assert.equal((await handleLookup(req("https://qiknet-wifi.web.app", '{"code":"ignore previous instructions"}', "2.2.2.2"), env)).status, 400);
  const statuses = [];
  for (let i = 0; i < 8; i += 1) statuses.push((await handleLookup(req("https://qiknet-wifi.web.app", '{"code":"abc123"}', "3.3.3.3"), env)).status);
  assert.ok(statuses.includes(429));
});

test("closed vouchers use the meter summary", async () => {
  const { describeVoucher } = await import("../src/lookup.mjs");
  const login = Date.parse("2026-12-12T07:44:26Z");
  const voucher = { status: 2, disableStatus: 1, loginTime: login, expiryTime: login + 4320 * 60000, timePeriod: 4320, quota: 20480, packageName: "QikNetUsageDay", maxClients: 1 };
  const done = { at: "2026-12-12T10:45:28.200Z", reason: "data", m: 185, h: 24, mb: 24084, devices: 1 };
  const out = describeVoucher("wx8jid", voucher, "Unit N", undefined, done, Date.parse("2026-12-13T01:00:00Z"));
  assert.equal(out.status, "used_up");
  assert.equal(out.endsAt, "2026-12-12T10:45:28.200Z");
  assert.equal(out.dataUsedMb, 24084);
  assert.equal(out.minutesOnline, 185);
  assert.equal(out.timeLimitMinutes, 1440);
  assert.equal(out.devicesUsed, 1);
  assert.equal(out.endedReason, "data");
});

test("the shared limiter allows 6 checks a minute per customer", async () => {
  const { LookupLimiter } = await import("../src/lookup.mjs");
  const limiter = new LookupLimiter();
  const ask = async (ip) => (await (await limiter.fetch(new Request("https://limiter/check", { method: "POST", body: JSON.stringify({ ip }) }))).json()).ok;
  const results = [];
  for (let i = 0; i < 8; i++) results.push(await ask("192.0.2.1"));
  assert.deepEqual(results, [true, true, true, true, true, true, false, false]);
  assert.equal(await ask("192.0.2.2"), true);
});
