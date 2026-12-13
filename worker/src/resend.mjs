import config from "../../config/sync.config.json" with { type: "json" };
import { maskPhone, sendSmsCampaign } from "../../src/sms.mjs";
import { allowedOrigin, respond } from "./lookup.mjs";

// Public "text me my code" for EcoCash buyers who lost their voucher code.
//
// The customer gives the EcoCash number they paid with, the branch and roughly when. If paid
// EcoCash sales match, their codes are sent by SMS to that same number. Codes are never shown
// on screen and the answer is the same whether or not anything matched, so knowing someone's
// number gives a stranger nothing. Limits: 3 tries an hour per visitor, 3 texts a day per
// number, 60 a day overall.

export const RESEND_PATH = "/public/code-resend";

export const BRANCHES = {
  STN_3: "Chikwana", STN_05: "Makoni", STN_04: "Unit C", STN1: "Unit L",
  STN_2: "Unit M", STN_08: "Unit N", STN_07: "Unit O", STN_06: "Zengeza 4",
};
const PLANS = { QikNet2hrsVoucher: "2 Hours", QikNetDailyVoucher: "6 Hours", QikNetBiDailyVoucher: "Full Day", QikNetWeeklyVoucher: "7 Days" };
const WINDOWS = ["hour", "today", "yesterday", "week"];
const DONE = "If that number paid with EcoCash at that branch in that time, we have sent the voucher code to it by SMS. It can take a minute to arrive.";

// 07XXXXXXXX, 7XXXXXXXX, 2637XXXXXXXX or +263 7X XXX XXXX -> { local: "07XXXXXXXX", intl: "2637XXXXXXXX" }
export function normalisePhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const nine = digits.length === 9 ? digits : digits.length === 10 && digits.startsWith("0") ? digits.slice(1)
    : digits.length === 12 && digits.startsWith("263") ? digits.slice(3) : null;
  return nine && /^7\d{8}$/.test(nine) ? { local: "0" + nine, intl: "263" + nine } : null;
}

export function branchCode(value) {
  const text = String(value ?? "").trim().toLowerCase();
  return Object.keys(BRANCHES).find((code) => code.toLowerCase() === text || BRANCHES[code].toLowerCase() === text || (text === "chikwanha" && code === "STN_3") || (text === "jambanja" && code === "STN_2")) ?? null;
}

// Harare is UTC+2 all year.
export function timeWindow(when, now = Date.now()) {
  const day = 86_400_000, offset = 2 * 3_600_000;
  const harareMidnight = Math.floor((now + offset) / day) * day - offset;
  if (when === "hour") return [now - 2 * 3_600_000, now];
  if (when === "today") return [Math.min(harareMidnight, now - 6 * 3_600_000), now];
  if (when === "yesterday") return [harareMidnight - day - 3_600_000, harareMidnight + 3_600_000];
  return [now - 7 * day, now];
}

export function matchSales(sales, { phone, branch, from, to }) {
  return sales
    .filter((sale) => sale.saleChannel === "PAYNOW" && sale.paymentStatus === "CONFIRMED" && sale.voucherCode)
    .filter((sale) => String(sale.customerPhone ?? "").replace(/\D/g, "").slice(-9) === phone.intl.slice(-9))
    .filter((sale) => sale.branchCode === branch)
    .filter((sale) => { const t = Date.parse(sale.createdAt); return t >= from && t <= to; })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
}

export function smsText(matches) {
  const when = (iso) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Harare", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const lines = matches.map((sale) => `${String(sale.voucherCode).toUpperCase()} - ${PLANS[sale.voucherType] ?? "Voucher"}, ${BRANCHES[sale.branchCode] ?? sale.branchCode}, bought ${when(sale.createdAt)}`);
  return [`QikNet: your voucher code${matches.length > 1 ? "s" : ""}:`, ...lines, "Keep your code private."].join("\n");
}

async function paynowSales(env, fetchImpl, oldest) {
  const base = String(env.QIKNET_API_BASE_URL).replace(/\/$/, "");
  const login = await fetchImpl(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: env.QIKNET_EMAIL, password: env.QIKNET_PASSWORD }), signal: AbortSignal.timeout(20_000) });
  const token = (await login.json().catch(() => ({}))).token;
  if (!login.ok || !token) throw new Error(`QikNet login failed (HTTP ${login.status})`);
  const sales = [];
  for (let page = 0; page < 3; page++) {
    const response = await fetchImpl(`${base}/super/sales?page=${page}&size=500&query=paynow`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`QikNet sales failed (HTTP ${response.status})`);
    const items = (await response.json()).items ?? [];
    sales.push(...items);
    // Newest first: stop once this page already reaches back past the window.
    if (items.length < 500 || items.some((sale) => Date.parse(sale.createdAt) < oldest)) break;
  }
  return sales;
}

export async function handleResend(request, env, { fetchImpl = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  const origin = allowedOrigin(request.headers.get("origin"));
  if (request.method === "OPTIONS") return respond({}, origin ? 204 : 403, origin);
  if (request.method !== "POST") return respond({ error: "Use POST." }, 405, origin);
  if (request.headers.get("origin") && !origin) return respond({ error: "Not allowed." }, 403, null);

  let body;
  try {
    const text = await request.text();
    if (text.length > 300) throw new Error();
    body = JSON.parse(text || "{}");
  } catch {
    return respond({ error: "bad_request" }, 400, origin);
  }
  const phone = normalisePhone(body.phone);
  const branch = branchCode(body.branch);
  const when = WINDOWS.includes(body.when) ? body.when : null;
  if (!phone) return respond({ error: "bad_phone", message: "Type the EcoCash number you paid with, for example 0771 234 567." }, 400, origin);
  if (!branch || !when) return respond({ error: "bad_request" }, 400, origin);

  const trusted = Boolean(env.LOOKUP_PROXY_KEY) && request.headers.get("x-qiknet-proxy-key") === env.LOOKUP_PROXY_KEY;
  const ip = (trusted ? (request.headers.get("x-client-ip") ?? "").trim().slice(0, 64) : "") || (request.headers.get("cf-connecting-ip") ?? "unknown");
  if (env.LOOKUP_LIMITER) {
    let allowed = false;
    try {
      const stub = env.LOOKUP_LIMITER.get(env.LOOKUP_LIMITER.idFromName("voucher-check"));
      allowed = (await (await stub.fetch("https://limiter/resend", { method: "POST", body: JSON.stringify({ ip, phone: phone.intl }) })).json()).ok === true;
    } catch (error) {
      console.error("code re-send limiter failed:", String(error?.message ?? error).slice(0, 120));
    }
    if (!allowed) return respond({ error: "busy", message: "Too many requests for now. Please try again later, or WhatsApp us." }, 429, origin);
  }

  const [from, to] = timeWindow(when, now());
  try {
    const matches = matchSales(await paynowSales(env, fetchImpl, from), { phone, branch, from, to });
    console.log("code re-send:", { phone: maskPhone(phone.intl), branch, when, matches: matches.length });
    if (matches.length && String(env.CODE_RESEND_LIVE) === "true") {
      await sendSmsCampaign({
        token: env.SMSPOP_TOKEN, campaignUrl: config.sms.campaignUrl, senderId: config.sms.senderId,
        recipient: phone.intl, campaignName: "QikNet code re-send", message: smsText(matches), retries: 2, retryDelayMs: 2_000, fetchImpl,
      });
    }
    return respond({ ok: true, message: DONE }, 200, origin);
  } catch (error) {
    console.error("code re-send failed:", String(error?.message ?? error).slice(0, 160));
    return respond({ error: "unavailable", message: "We could not send it right now. Please try again in a few minutes, or WhatsApp us." }, 503, origin);
  }
}
