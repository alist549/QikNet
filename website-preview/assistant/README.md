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

4. Replace the footer's "Call support" bar with the question links in `help-bar.html`.
   Its styles are already in `assist-portal.css`. It is a "Get instant help" ticker: 12 question buttons slide past slowly,
   a small QikNet Assist robot sits on the left and lights up the next question (tapping the robot opens the chat), and the slide pauses on touch, hover or keyboard focus.
   Each button has `data-icon` (wifi, cash, clock, link, gauge, block, key, tag, star, pin, sat, chat); assist.js adds the icon and the robot.
   With reduced motion on, it is a plain row you can swipe.
   assist.js pins this bar to the bottom of the screen on every page and screen size (so it is seen without scrolling),
   adds matching bottom padding to the page, hides the bar while the chat is open, and hides the box it came from if that box is left empty.
   It sets the CSS variable `--qa-dock` to the bar's height: use `bottom: calc(14px + var(--qa-dock, 0px))` on any other fixed bottom bar.
   The phone numbers stay reachable inside the chat ("Talk to a person").

## The question links on the website

Put `help-bar.html` under the Questions section and add `assist-help.css` to the page.
Any element with `data-qa-open` opens the chat; `data-qa-ask="question"` opens it and asks that question.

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

## "Paid but got no code" and "lost code": Text me my code

The assistant asks for the EcoCash number the customer paid with, the branch and roughly when (last hour, earlier today,
yesterday, this week), then calls `POST /public/code-resend` on the Worker with `{"phone","branch","when"}`.
If confirmed EcoCash sales match, the codes (up to 3) are sent by SMS to that same number. The code is never shown on screen,
and the answer is the same whether or not anything matched. Limits: 3 tries an hour per visitor, 3 texts a day per number,
60 a day overall.

Add a backend route `POST /api/public/code-resend` that forwards to
`https://qiknet-automation.alistairpatsanza4.workers.dev/public/code-resend` exactly like the voucher-check route, with the same
two headers (`x-qiknet-proxy-key`, `x-client-ip`) and CORS for `https://portal-eu.ruijienetworks.com`. Then set
`window.QIKNET_ASSIST = { ..., resendUrl: "/api/public/code-resend" }` (website) or the full https://qiknet-wifi.web.app URL (hotspot pages).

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
- Proxying: all forwarded checks come from one server, so the backend must send two headers or every customer shares one
  6-a-minute limit: `x-qiknet-proxy-key: <key>` and `x-client-ip: <the customer's IP>`. Alistair has the key and passes it
  on privately. Keep it in the backend's environment settings only, never in page code or in git.
- The API is read-only: it reuses the monitor's existing Ruijie session and cannot change, create or disable anything.
- Answers are never cached (`cache-control: no-store`).

## Hotspot pages: live since 13 Dec 2026

The assistant is published on all 7 Ruijie hotspot login pages with:

    window.QIKNET_ASSIST = { mode: "portal", face: "./img/assist.webp",
      lookupUrl: "https://qiknet-wifi.web.app/api/public/voucher-check", resend: false };

`resend: false` hides "Text me my code", because qiknet-wifi.web.app has no /api/public/code-resend route yet
(a phone that is not logged in can only reach qiknet-wifi.web.app). Once that route exists, drop `resend: false`.
