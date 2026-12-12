# QikNet Wi-Fi home page redesign (preview only)

New landing page for qiknet-wifi.web.app styled after the Dec 2026 Starlink posters.
Not deployed. The live site is an Angular app whose source is not in this repo.

Run: `node website-preview/tools/server.js` then open http://localhost:4300.
`/` serves the new page; every other path (/buy, /login, /api, /privacy) is proxied to the live site,
so the real EcoCash buy flow is what you reach from the buttons.
