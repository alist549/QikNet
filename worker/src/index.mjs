import { RESEND_PATH, handleResend } from "./resend.mjs";
import { MONITOR_REPORT_KEY, runMonitor } from "./monitor.mjs";
import { SYNC_REPORT_KEY, runSync } from "./sync.mjs";
import { BLOCKER_DAY_REPORT_KEY, BLOCKER_STATE_KEY, finishBlockerDay, isHarareMidnight, runBlocker } from "./blocker.mjs";
// Every named export of this entry module must be a Workers handler, so the
// cron constants live in shared.mjs.
import config from "../../config/sync.config.json" with { type: "json" };
import { SPEED_LOG_PREFIX, harareDate, runSpeedLog, summariseDay } from "./speed.mjs";
import { LOOKUP_PATH, handleLookup } from "./lookup.mjs";
import { BLOCKER_CRON, MONITOR_CRON, MONTHLY_SYNC_CRON, SPEED_CRON, SYNC_CRON, parseBoolean, splitList } from "./shared.mjs";

export default {
  async scheduled(event, env) {
    if (event.cron === MONITOR_CRON) {
      const report = await runMonitor(env, { sendSms: parseBoolean(env.MONITOR_SEND_SMS, false) });
      if (report.errors.length) throw new Error(`Station monitor finished with ${report.errors.length} error(s).`);
      return;
    }
    if (event.cron === MONTHLY_SYNC_CRON || event.cron === SYNC_CRON) {
      const monthly = event.cron === MONTHLY_SYNC_CRON;
      // On the 1st the monthly top-up owns the stock; skip the daily check so they never overlap.
      if (!monthly && new Date(event.scheduledTime).getUTCDate() === 1) return;
      const report = await runSync(env, {
        dryRun: !parseBoolean(env.SYNC_LIVE, false),
        minimum: monthly ? config.stockPolicy.target : config.stockPolicy.emergencyBelow,
        // No "all stock OK" SMS: only a branch that was actually topped up gets a text.
        sendHealthySms: false,
      });
      if (report.errors.length) throw new Error(`Voucher sync finished with ${report.errors.length} error(s).`);
      return;
    }
    if (event.cron === BLOCKER_CRON) {
      const live = parseBoolean(env.BLOCKER_LIVE, false);
      const midnight = isHarareMidnight(new Date(event.scheduledTime));
      // At 00:00 Harare: send the day report. Blocks are released whenever their time is up.
      if (midnight) await finishBlockerDay(env, { sendSms: parseBoolean(env.BLOCKER_REPORT_SMS, false) });
      const report = await runBlocker(env, { live });
      if (report.errors.length) throw new Error(`Blocker finished with ${report.errors.length} error(s).`);
      return;
    }
    if (event.cron === SPEED_CRON) {
      await runSpeedLog(env);
      return;
    }
    console.warn(`Unrecognised cron trigger: ${event.cron}`);
  },

  // Manual runs and status, protected by the MANUAL_RUN_TOKEN secret:
  //   GET  /status
  //   POST /run/monitor?send_sms=false
  //   POST /run/sync?dry_run=true&branches=Unit%20M
  //   POST /run/sync?dry_run=false&confirm_live_upload=true[&send_sms=false][&minimum=100]
  //        (tops up every group below minimum, default the 1000 target, to 1000)
  //   POST /run/blocker?live=false            (live=true needs BLOCKER_LIVE on)
  //   GET  /speed?date=YYYY-MM-DD[&raw=true]  (speed log: per-site summary, raw entries on request)
  //   POST /run/speed                         (one speed-log run now)
  //   POST /public/voucher {code}             (no token: QikNet Assist voucher check, rate limited)
  async fetch(request, env) {
    if (new URL(request.url).pathname === LOOKUP_PATH) return handleLookup(request, env);
    if (new URL(request.url).pathname === RESEND_PATH) return handleResend(request, env);
    if (!env.MANUAL_RUN_TOKEN || !(await authorised(request, env.MANUAL_RUN_TOKEN))) {
      return json({ error: "Unauthorised." }, 401);
    }
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/status") {
      const [monitor, sync, blocker, blockerDay] = await Promise.all([
        env.STATE.get(MONITOR_REPORT_KEY, "json"),
        env.STATE.get(SYNC_REPORT_KEY, "json"),
        env.STATE.get(BLOCKER_STATE_KEY, "json").then((state) => state?.lastReport ?? null),
        env.STATE.get(BLOCKER_DAY_REPORT_KEY, "json"),
      ]);
      return json({ monitor, sync, blocker, blockerDay });
    }

    if (request.method === "POST" && url.pathname === "/run/monitor") {
      return json(await runMonitor(env, { sendSms: parseBoolean(url.searchParams.get("send_sms"), false) }));
    }

    if (request.method === "POST" && url.pathname === "/run/sync") {
      const dryRun = parseBoolean(url.searchParams.get("dry_run"), true);
      if (!dryRun && !parseBoolean(url.searchParams.get("confirm_live_upload"), false)) {
        return json({ error: "A live sync needs confirm_live_upload=true." }, 400);
      }
      return json(await runSync(env, {
        dryRun,
        branches: splitList(url.searchParams.get("branches")),
        sendHealthySms: false,
        sendRefillSms: parseBoolean(url.searchParams.get("send_sms"), true),
        minimum: Number(url.searchParams.get("minimum")) || config.stockPolicy.target,
      }));
    }

    if (request.method === "POST" && url.pathname === "/run/blocker") {
      const live = parseBoolean(url.searchParams.get("live"), false) && parseBoolean(env.BLOCKER_LIVE, false);
      return json(await runBlocker(env, { live }));
    }

    if (request.method === "GET" && url.pathname === "/speed") {
      const date = url.searchParams.get("date") || harareDate(new Date());
      const day = await env.STATE.get(SPEED_LOG_PREFIX + date, "json");
      if (!day) return json({ error: `No speed log for ${date}.` }, 404);
      const body = { date, checks: day.entries.length, summary: summariseDay(day), latest: day.entries.at(-1) };
      if (parseBoolean(url.searchParams.get("raw"), false)) body.entries = day.entries;
      return json(body);
    }

    if (request.method === "POST" && url.pathname === "/run/speed") {
      return json(await runSpeedLog(env));
    }

    return json({ error: "Not found." }, 404);
  },
};

async function authorised(request, expected) {
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  // Compare digests so the check takes the same time whatever is supplied.
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export { LookupLimiter } from "./lookup.mjs";
