# QikNet Assist v2: hand-over for the website and the hotspot login pages

One script, `assist.js`, runs on both qiknet-wifi.web.app and the Ruijie hotspot login pages.
It is based on the `assets/assist.js` that is live today, so the look and the flying robot are unchanged.

## What is new

- Topics: voucher not working, paid with EcoCash but no code, lost code, time and data left, slow Wi-Fi,
  blocked device, which plan to buy, buying, getting online, coverage, Starlink, and hand-over to a person.
- "My voucher is not working" asks for the code, shows the usage card, then says the reason in plain words:
  time ended, data limit reached, already signed in on another device, not used yet, switched off, station offline.
- Hotspot mode: phone numbers instead of WhatsApp links (WhatsApp cannot open before login), the EcoCash button's
  own link is reused so the station and session are kept, and "Use this code to log in" fills the Voucher box.

## Website (qiknet-wifi.web.app)

1. Replace `assets/assist.js` with this `assist.js`. The chat styles already in `index.html` are reused as they are.
2. Nothing else is needed. With no settings it runs in website mode and calls `POST /public/voucher` on the same site.

## Hotspot login pages (each "QikNet <branch> Dec 2026" portal)

1. Add to the portal folder: `js/assist.js`, `css/assist.css` (this is `assist-portal.css`), `img/assist.webp`,
   and `img/starlink-orbit.webp` from the website (the chat background).
2. In `index.html`, before `</head>`:
   `<link rel="stylesheet" href="./css/assist.css">`
3. Before `</body>`, after the existing scripts:
   ```html
   <script>window.QIKNET_ASSIST = { mode: "portal", face: "./img/assist.webp",
     lookupUrl: "https://qiknet-wifi.web.app/api/public/voucher-check" };</script>
   <script src="./js/assist.js" defer></script>
   ```

4. Replace the footer's "Call support" bar with a help bar that opens the assistant (any element with `data-qa-open` opens the chat):
   ```html
   <footer>
     <div class="wrap footer-inner help-bar">
       <div class="help-copy"><strong>Need help? Get answers right now.</strong>
         <span>QikNet Assist checks your voucher and sorts out payment and connection problems, any time.</span></div>
       <button type="button" class="help-chat" data-qa-open><img src="./img/assist.webp" alt="" width="30" height="30"><span>Chat with QikNet Assist</span></button>
     </div>
   </footer>
   ```
   The phone numbers stay reachable inside the chat ("talk to a person").

Settings (all optional): `mode` ("site" or "portal"), `siteUrl`, `lookupUrl`, `face`, `demo` (sample data, previews only).

## The voucher check API

`POST https://qiknet-automation.alistairpatsanza4.workers.dev/public/voucher` with JSON `{"code":"abc123"}`.
No key is needed. It is read-only and returns one voucher only:

```json
{ "found": true, "code": "abc123", "branch": "Unit N", "plan": "Full Day", "status": "active",
  "firstUsed": "2026-12-13T06:10:00.000Z", "endsAt": "2026-12-14T06:10:00.000Z",
  "timeLimitMinutes": 1440, "minutesSinceFirstUse": 310, "minutesOnline": 262,
  "dataUsedMb": 3180, "dataCapMb": 20480, "devicesNow": 1, "maxDevices": 1,
  "devices": [{ "id": "•••• 5D1A", "branch": "Unit N" }], "branchOnline": true }
```

`status` is one of `unused`, `active`, `finished`, `used_up`, `disabled`. Unknown code: `{"found": false}`.
Other answers: 400 `bad_code`, 429 `busy`, 503 `unavailable`.

**Route it through the website.** Before login a phone can only reach qiknet-wifi.web.app, so the browser must not call
workers.dev directly (the live `/connection` page does this today and fails before login). Add a route on the site's
backend, for example `POST /api/public/voucher-check`, that forwards the JSON body to the Worker address above and
returns the answer unchanged. Then:

- website: set `window.QIKNET_LOOKUP_URL = "/api/public/voucher-check"` (or add a Firebase rewrite for `/public/voucher`);
- `/connection` page: call the same route instead of the workers.dev address;
- hotspot pages: use the `lookupUrl` shown above, and allow the origin `https://portal-eu.ruijienetworks.com` in that
  route's CORS answer (POST, `content-type` header, no credentials).

Do not add workers.dev or run.app to the Ruijie pre-login allow list. Shared cloud addresses there reopen the free-internet tunnel.

## "Paid but got no code" and "lost code"

The assistant sends the customer back to the Vouchers page on the same phone, because the site already keeps the pending
payment and the last receipt there. A stronger version needs one small addition on the site's backend, since payments are
not in the Worker: `POST /api/public/paynow/recover` with `{ "phone": "07...", "last4": "<last 4 of the payment reference>" }`
that re-sends or shows the code only when both match a paid sale from the last 24 hours, with a limit of 3 tries per phone per hour.

## Safety

- No AI model. Answers are fixed text picked by keywords, so there is no prompt to inject and nothing to "jailbreak".
  Messages about instructions, admin, tokens, other people's vouchers or free access get one fixed refusal.
- Customer text is never run or inserted as HTML. Everything is written with `textContent`. Links are a fixed list and only
  `https:`, `tel:` or same-site paths are accepted. API values are length-limited before display.
- The only network call is the voucher check. The browser holds no key, password or token.
- The API accepts only a 4 to 12 character code, answers for one voucher at a time, and never lists or searches.
  It returns no phone numbers and no full device addresses (last 4 characters only).
- Limits: 6 checks a minute per IP and 120 a minute overall in the Worker, plus a 5 second gap in the chat.
  Codes are random 6-character strings, so guessing is not practical at that rate.
- Proxying: all forwarded checks come from one server, so the proxy must send two headers or every customer shares one
  6-a-minute limit: `x-qiknet-proxy-key: <shared key>` and `x-client-ip: <the customer's IP>`. The key is a Worker secret
  (`LOOKUP_PROXY_KEY`) that Alistair hands over privately. It stays on the server and never goes into page code.
- The API is read-only: it reuses the monitor's existing Ruijie session and cannot change, create or disable anything.
- Answers are never cached (`cache-control: no-store`).
