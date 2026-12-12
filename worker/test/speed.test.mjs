import assert from "node:assert/strict";
import test from "node:test";
import { harareDate, parsePing, summariseDay } from "../src/speed.mjs";

test("parsePing reads loss, average and max", () => {
  const text = "64 bytes from 1.1.1.1: seq=0 ttl=57 time=40.0 ms\n64 bytes from 1.1.1.1: seq=1 ttl=57 time=60.0 ms\n--- ping statistics ---\n4 packets transmitted, 2 packets received, 50% packet loss\n";
  assert.deepEqual(parsePing(text), { loss: 50, avg: 50, max: 60 });
  assert.deepEqual(parsePing("4 packets transmitted, 0 packets received, 100% packet loss"), { loss: 100, avg: null, max: null });
  assert.deepEqual(parsePing("garbage"), { loss: null, avg: null, max: null });
});

test("harareDate rolls over at 22:00 UTC", () => {
  assert.equal(harareDate(new Date("2026-12-12T21:59:00Z")), "2026-12-12");
  assert.equal(harareDate(new Date("2026-12-12T22:00:00Z")), "2026-12-13");
});

test("summariseDay gives median latency, loss and offline counts per site", () => {
  const day = { entries: [
    { sites: { A: { online: true, ms: 40, loss: 0, localMs: 2, downMbps: 5 }, B: { online: false } } },
    { sites: { A: { online: true, ms: 60, loss: 25, localMs: 3, downMbps: 9 }, B: { online: false } } },
    { sites: { A: { online: true, ms: 200, loss: 0, localMs: 2, downMbps: 1 }, B: { online: true, ms: 50, loss: 0 } } },
  ] };
  const s = summariseDay(day);
  assert.equal(s.A.medianMs, 60);
  assert.equal(s.A.worstTenthMs, 200);
  assert.equal(s.A.checksWithLoss, 1);
  assert.equal(s.A.peakDownMbps, 9);
  assert.equal(s.B.offline, 2);
  assert.equal(s.B.checks, 3);
});
