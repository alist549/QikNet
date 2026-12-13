import { RuijieConsole } from "./console.mjs";
import { BLOCKER_STATE_KEY } from "./blocker.mjs";

// Public voucher lookup for QikNet Assist on qiknet-wifi.web.app.
//
// A customer types their voucher code and gets back how it has been used:
// branch, plan, status, first sign-in, end time, time and data used, and how
// many devices used it (each shown only as the last 4 characters of its MAC).
//
// Guardrails:
// - No sign-in on this path: it reuses the console session the blocker keeps in
//   KV and never writes KV (no extra logins that could lock the account or
//   kick the blocker's session, no KV write quota used).
// - Strict input: a code is 4-12 letters/digits, nothing else is read from the
//   request. Answers are plain JSON data; the page renders them as text.
// - Rate limits: per IP (Workers rate-limit binding when present, plus an
//   in-memory window per isolate) and a per-isolate global cap, so codes can't
//   be guessed at scale and the Ruijie console isn't hammered.
// - Minimal data: no phone numbers, no full MACs, no other customers' data,
//   and "not found" looks the same whatever the reason.
// - CORS only for the QikNet site and local previews; responses are not cached.

export const LOOKUP_PATH = "/public/voucher";
const BRANCH_NAMES = { Jambanja: "Unit M", Chikwanha: "Chikwana" };
const CODE = /^[a-z0-9]{4,12}$/;
const PER_IP = { limit: 6, windowMs: 60_000 };
const GLOBAL = { limit: 120, windowMs: 60_000 };
const ALLOWED_ORIGINS = [/^https:\/\/qiknet-wifi\.web\.app$/, /^https:\/\/qiknet-wifi\.firebaseapp\.com$/, /^https:\/\/portal-eu\.ruijienetworks\.com$/, /^https:\/\/qiknet-automation\.alistairpatsanza4\.workers\.dev$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];

const hits = new Map();
let globalHits = [];

export function normaliseCode(value) {
  const code = String(value ?? "").trim().toLowerCase();
  return CODE.test(code) ? code : null;
}

export function maskMac(mac) {
  const hex = String(mac ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
  return hex.length >= 4 ? `•••• ${hex.slice(-4)}` : "••••";
}

export function allowedOrigin(origin) {
  return origin && ALLOWED_ORIGINS.some((pattern) => pattern.test(origin)) ? origin : null;
}

export function respond(body, status, origin) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    vary: "Origin",
  };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "POST, OPTIONS";
    headers["access-control-allow-headers"] = "content-type";
    headers["access-control-max-age"] = "600";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function overLimit(ip, now) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < PER_IP.windowMs);
  globalHits = globalHits.filter((t) => now - t < GLOBAL.windowMs);
  if (recent.length >= PER_IP.limit || globalHits.length >= GLOBAL.limit) return true;
  recent.push(now);
  globalHits.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

// Turns a Ruijie voucher record and the usage meter entry into the customer view.
export function describeVoucher(code, voucher, site, entry, done, now = Date.now()) {
  const status = Number(voucher.status);
  const loginTime = Number(voucher.loginTime) || null;
  const expiry = Number(voucher.expiryTime) || null;
  let state = status === 1 ? "unused" : status === 2 ? "active" : "finished";
  if (state === "active" && expiry && expiry <= now) state = "finished";
  if (Number(voucher.disableStatus) === 1) state = done ? "used_up" : "disabled";
  const devices = Object.entries(entry?.d ?? {}).map(([mac, device]) => ({ id: maskMac(mac), branch: device.site ?? null }));
  // Once the meter closes a voucher it drops the live entry and keeps a summary in `done`: use that for finished vouchers.
  const closedAt = state === "used_up" && done?.at ? Date.parse(done.at) || null : null;
  const end = closedAt ?? expiry;
  const usageHours = Number(entry?.h ?? done?.h) || null;
  const plan = planName(voucher.packageName);
  return {
    found: true,
    code,
    branch: site,
    plan,
    status: state,
    firstUsed: loginTime ? new Date(loginTime).toISOString() : null,
    endsAt: state === "unused" ? null : end ? new Date(end).toISOString() : null,
    timeLimitMinutes: usageHours ? usageHours * 60 : Number(voucher.timePeriod) || null,
    minutesSinceFirstUse: loginTime ? Math.max(0, Math.round(((end && end < now ? end : now) - loginTime) / 60_000)) : 0,
    minutesOnline: entry?.h ? Math.round(entry.m) : done?.m != null ? Math.round(done.m) : null,
    dataUsedMb: entry ? Math.round(entry.mb) : done?.mb != null ? Math.round(done.mb) : status === 1 ? 0 : null,
    devicesUsed: devices.length || Number(done?.devices) || 0,
    dataCapMb: Number(voucher.quota) || null,
    devicesNow: Number(voucher.currentClients) || 0,
    maxDevices: Number(voucher.maxClients) || null,
    devices,
    lastSeen: entry?.at ?? null,
    endedReason: done?.reason ?? null,
  };
}

const PLANS = [[/2hrs/i, "2 Hours"], [/6hrs/i, "6 Hours"], [/week/i, "Weekly"], [/month/i, "Monthly"], [/(dailyvoucher|usageday)$/i, "Full Day"]];
export function planName(pkg) {
  const name = String(pkg ?? "");
  return PLANS.find(([pattern]) => pattern.test(name))?.[1] ?? "Voucher";
}

export async function handleLookup(request, env, { fetchImpl = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  const origin = allowedOrigin(request.headers.get("origin"));
  if (request.method === "OPTIONS") return respond({}, origin ? 204 : 403, origin);
  if (request.method !== "POST") return respond({ error: "Use POST." }, 405, origin);
  if (request.headers.get("origin") && !origin) return respond({ error: "Not allowed." }, 403, null);

  // When the website's backend forwards a check, every request arrives from that one server. A proxy that
  // proves itself with the shared key may pass the customer's own address so the per-person limit still works.
  const proxyKey = request.headers.get("x-qiknet-proxy-key");
  const trustedProxy = Boolean(env.LOOKUP_PROXY_KEY) && proxyKey === env.LOOKUP_PROXY_KEY;
  const forwarded = trustedProxy ? (request.headers.get("x-client-ip") ?? "").trim().slice(0, 64) : "";
  const ip = forwarded || (request.headers.get("cf-connecting-ip") ?? "unknown");
  if (env.LOOKUP_LIMIT?.limit) {
    const { success } = await env.LOOKUP_LIMIT.limit({ key: ip });
    if (!success) return respond({ error: "busy", message: "Too many checks. Please wait a minute and try again." }, 429, origin);
  }
  if (env.LOOKUP_LIMITER) {
    // One Durable Object keeps the counts for every Worker instance, so the limits hold however requests are spread.
    let allowed = true;
    try {
      const stub = env.LOOKUP_LIMITER.get(env.LOOKUP_LIMITER.idFromName("voucher-check"));
      const answer = await stub.fetch("https://limiter/check", { method: "POST", body: JSON.stringify({ ip }) });
      allowed = (await answer.json()).ok !== false;
    } catch (error) {
      console.error("voucher check limiter failed:", String(error?.message ?? error).slice(0, 120));
    }
    if (!allowed) return respond({ error: "busy", message: "Too many checks. Please wait a minute and try again." }, 429, origin);
  }
  if (overLimit(ip, now())) return respond({ error: "busy", message: "Too many checks. Please wait a minute and try again." }, 429, origin);

  let body = {};
  try {
    const text = await request.text();
    if (text.length > 200) return respond({ error: "bad_code" }, 400, origin);
    body = JSON.parse(text || "{}");
  } catch {
    return respond({ error: "bad_code" }, 400, origin);
  }
  const code = normaliseCode(body?.code);
  if (!code) return respond({ error: "bad_code", message: "A voucher code is 4 to 12 letters and numbers." }, 400, origin);

  const state = await env.STATE.get(BLOCKER_STATE_KEY, "json");
  if (!state?.session?.cookies) return respond({ error: "unavailable", message: "Voucher check is not available right now. Please try again in a few minutes." }, 503, origin);
  const ruijie = new RuijieConsole({ user: env.RUIJIE_WEB_USER, password: "", baseUrl: env.RUIJIE_API_BASE_URL, fetchImpl });
  ruijie.importCookies(state.session.cookies);
  try {
    await ruijie.ensureSession();
    const entry = state.usage?.v?.[code];
    const cachedSite = entry?.s ?? state.voucherCache?.[code]?.site;
    const sites = [...ruijie.sites].sort((a, b) => (b.name === cachedSite) - (a.name === cachedSite));
    for (const site of sites) {
      const result = await ruijie.api(`/intlSamVoucher/getList/${encodeURIComponent(ruijie.user)}/${encodeURIComponent(site.groupId)}`, { querys: { start: 0, pageSize: 10, name: code } });
      const voucher = result?.voucherData?.list?.find((item) => String(item.voucherCode).toLowerCase() === code);
      if (voucher) {
        // Customers know the branches by the names on the website, and whether the station is up explains most "not working" cases.
        const answer = describeVoucher(code, voucher, BRANCH_NAMES[site.name] ?? site.name, entry, state.usage?.done?.[code], now());
        return respond({ ...answer, branchOnline: typeof site.online === "boolean" ? site.online : null }, 200, origin);
      }
    }
    return respond({ found: false, code }, 200, origin);
  } catch (error) {
    console.error("voucher check failed:", String(error?.message ?? error).slice(0, 200));
    return respond({ error: "unavailable", message: "Voucher check is not available right now. Please try again in a few minutes." }, 503, origin);
  }
}

// Shared counter for the public voucher check: 6 checks a minute per customer, 120 a minute overall.
export class LookupLimiter {
  constructor(state) {
    this.state = state;
    this.hits = new Map();
    this.all = [];
  }

  async fetch(request) {
    const body = await request.json().catch(() => ({}));
    if (new URL(request.url).pathname === "/resend") return Response.json({ ok: await this.resendAllowed(body) });
    const key = String(body.ip ?? "unknown").slice(0, 64);
    const now = Date.now();
    this.all = this.all.filter((t) => now - t < GLOBAL.windowMs);
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < PER_IP.windowMs);
    if (recent.length >= PER_IP.limit || this.all.length >= GLOBAL.limit) return Response.json({ ok: false });
    recent.push(now);
    this.all.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) this.hits.clear();
    return Response.json({ ok: true });
  }

  // Code re-sends cost an SMS each: at most 3 an hour per visitor, 3 a day per phone number, 60 a day overall.
  // Kept in storage so the limits survive restarts.
  async resendAllowed({ ip, phone }) {
    const storage = this.state?.storage;
    const now = Date.now();
    const read = async (key) => ((storage ? await storage.get(key) : this.hits.get(key)) ?? []).filter((t) => now - t < 86_400_000);
    const ipKey = `r:ip:${String(ip ?? "unknown").slice(0, 64)}`, phoneKey = `r:ph:${String(phone ?? "").slice(-9)}`, allKey = "r:all";
    const [byIp, byPhone, all] = await Promise.all([read(ipKey), read(phoneKey), read(allKey)]);
    if (byIp.filter((t) => now - t < 3_600_000).length >= 3 || byPhone.length >= 3 || all.length >= 60) return false;
    const save = { [ipKey]: [...byIp, now], [phoneKey]: [...byPhone, now], [allKey]: [...all, now] };
    if (storage) await storage.put(save); else for (const [k, v] of Object.entries(save)) this.hits.set(k, v);
    return true;
  }
}
