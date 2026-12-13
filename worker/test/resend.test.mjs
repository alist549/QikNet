import test from "node:test";
import assert from "node:assert/strict";
import { branchCode, handleResend, matchSales, normalisePhone, smsText, timeWindow } from "../src/resend.mjs";
import { LookupLimiter } from "../src/lookup.mjs";

const NOW = Date.parse("2026-12-13T10:00:00Z"); // 12:00 Harare
const sale = (o) => ({ saleChannel: "PAYNOW", paymentStatus: "CONFIRMED", voucherCode: "abc123", voucherType: "QikNetBiDailyVoucher", branchCode: "STN_08", customerPhone: "0771234567", createdAt: "2026-12-13T09:30:00Z", ...o });

test("phone numbers in any common form", () => {
  for (const v of ["0771234567", "771234567", "263771234567", "+263 77 123 4567"]) assert.deepEqual(normalisePhone(v), { local: "0771234567", intl: "263771234567" });
  for (const v of ["12345", "0871234567", "", null, "07712345678"]) assert.equal(normalisePhone(v), null);
});

test("branches by name or code", () => {
  assert.equal(branchCode("Unit N"), "STN_08");
  assert.equal(branchCode("unit m"), "STN_2");
  assert.equal(branchCode("Jambanja"), "STN_2");
  assert.equal(branchCode("STN_04"), "STN_04");
  assert.equal(branchCode("Harare"), null);
});

test("only confirmed EcoCash sales for that number, branch and time match", () => {
  const phone = normalisePhone("0771234567");
  const [from, to] = timeWindow("hour", NOW);
  const sales = [
    sale({}),
    sale({ voucherCode: "other1", customerPhone: "0779999999" }),
    sale({ voucherCode: "other2", branchCode: "STN1" }),
    sale({ voucherCode: "other3", createdAt: "2026-12-12T09:30:00Z" }),
    sale({ voucherCode: "other4", saleChannel: "ADMIN" }),
    sale({ voucherCode: "other5", paymentStatus: "PENDING" }),
  ];
  assert.deepEqual(matchSales(sales, { phone, branch: "STN_08", from, to }).map((s) => s.voucherCode), ["abc123"]);
});

test("time windows follow Harare days", () => {
  const [yFrom, yTo] = timeWindow("yesterday", NOW);
  assert.equal(new Date(yFrom).toISOString(), "2026-12-11T21:00:00.000Z");
  assert.equal(new Date(yTo).toISOString(), "2026-12-12T23:00:00.000Z");
});

test("SMS text has the code, plan, branch and time", () => {
  assert.equal(smsText([sale({})]), "QikNet: your voucher code:\nABC123 - Full Day, Unit N, bought 13 Dec, 11:30\nKeep your code private.");
});

function fakeEnv(sales, sent) {
  const limiter = new LookupLimiter();
  return {
    env: {
      QIKNET_API_BASE_URL: "https://api.test/api", QIKNET_EMAIL: "e", QIKNET_PASSWORD: "p", SMSPOP_TOKEN: "t", CODE_RESEND_LIVE: "true",
      LOOKUP_LIMITER: { idFromName: () => "id", get: () => ({ fetch: (url, init) => limiter.fetch(new Request(url, init)) }) },
    },
    fetchImpl: async (url, init) => {
      if (url.endsWith("/auth/login")) return Response.json({ token: "x" });
      if (url.includes("/super/sales")) return Response.json({ items: sales });
      sent.push(JSON.parse(init.body));
      return Response.json({ ok: true });
    },
  };
}
const post = (body, ip = "1.1.1.1") => new Request("https://w/public/code-resend", { method: "POST", headers: { origin: "https://qiknet-wifi.web.app", "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });

test("a match is texted to the paying number; the answer never shows the code", async () => {
  const sent = [];
  const { env, fetchImpl } = fakeEnv([sale({})], sent);
  const res = await handleResend(post({ phone: "077 123 4567", branch: "Unit N", when: "hour" }), env, { fetchImpl, now: () => NOW });
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!/abc123/i.test(text));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].manual_contacts, "263771234567");
  assert.match(sent[0].message, /ABC123/);
});

test("no match gives the same answer and sends nothing", async () => {
  const sent = [];
  const { env, fetchImpl } = fakeEnv([sale({})], sent);
  const hit = await (await handleResend(post({ phone: "0771234567", branch: "Unit N", when: "hour" }), env, { fetchImpl, now: () => NOW })).json();
  const miss = await (await handleResend(post({ phone: "0779999999", branch: "Unit N", when: "hour" }, "2.2.2.2"), env, { fetchImpl, now: () => NOW })).json();
  assert.deepEqual(hit, miss);
  assert.equal(sent.length, 1);
});

test("limits: 3 tries an hour per visitor and 3 texts a day per number", async () => {
  const sent = [];
  const { env, fetchImpl } = fakeEnv([sale({})], sent);
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await handleResend(post({ phone: "0771234567", branch: "Unit N", when: "hour" }, "9.9.9.9"), env, { fetchImpl, now: () => NOW })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
  const other = await handleResend(post({ phone: "0771234567", branch: "Unit N", when: "hour" }, "8.8.8.8"), env, { fetchImpl, now: () => NOW });
  assert.equal(other.status, 429);
});

test("bad input and other sites are refused", async () => {
  const { env, fetchImpl } = fakeEnv([], []);
  assert.equal((await handleResend(post({ phone: "123", branch: "Unit N", when: "hour" }), env, { fetchImpl })).status, 400);
  assert.equal((await handleResend(post({ phone: "0771234567", branch: "Nowhere", when: "hour" }), env, { fetchImpl })).status, 400);
  const evil = new Request("https://w/public/code-resend", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
  assert.equal((await handleResend(evil, env, { fetchImpl })).status, 403);
});
