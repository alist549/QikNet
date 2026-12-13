/* QikNet Assist v2 for qiknet-wifi.web.app and the hotspot login (captive portal) pages.
   Rule-based: fixed answers chosen by keywords. There is no AI model behind it, so there
   is no prompt to inject. The only network call is the voucher check (one code at a time).
   Options (all optional), set before this script loads:
     window.QIKNET_ASSIST = { mode: 'site' | 'portal', siteUrl, lookupUrl, face, demo } */
(function () {
  var CFG = window.QIKNET_ASSIST || {};
  var PORTAL = CFG.mode === 'portal';
  var SITE = (CFG.siteUrl || (PORTAL ? 'https://qiknet-wifi.web.app' : '')).replace(/\/$/, '');
  var WA = 'https://wa.me/263777923102', WA2 = 'https://wa.me/263785076944';
  var face = CFG.face || 'brand/assist.webp';
  var LOOKUP = CFG.lookupUrl || window.QIKNET_LOOKUP_URL || SITE + '/public/voucher';
  var DEMO = !!CFG.demo;
  // resend: false hides "Text me my code" where /public/code-resend can't be reached (for example a hotspot page before login).
  var CAN_RESEND = CFG.resend !== false;
  var RESEND = CFG.resendUrl || window.QIKNET_RESEND_URL || LOOKUP.replace(/\/public\/voucher(-check)?$/, function (m, x) { return x ? '/public/code-resend' : '/public/code-resend'; });
  // Before login the hotspot only reaches the QikNet site, so WhatsApp links cannot open there: show phone numbers instead.
  var contact = function () {
    return PORTAL ? [{ label: 'Call 0777 923 102', href: 'tel:+263777923102' }, { label: 'Call 0785 076 944', href: 'tel:+263785076944' }]
      : [{ label: 'WhatsApp +263 77 792 3102', href: WA }, { label: 'WhatsApp +263 78 507 6944', href: WA2 }];
  };
  var team = PORTAL ? 'call us' : 'WhatsApp us';
  // On the hotspot page the EcoCash button already carries the station and session, so reuse its link.
  var buyHref = function () { var b = document.getElementById('ecocash_btn'); return (b && b.href) || SITE + '/buy'; };
  var buy = function () { return [{ label: PORTAL ? 'Buy with EcoCash' : 'Vouchers', href: buyHref() }]; };
  var starlink = function (label) { return PORTAL ? contact() : [{ label: label, href: WA }]; };
  var START = ['My voucher is not working', 'I paid but got no code', 'How much is Wi-Fi?', 'Check time and data left'];
  var lastLookup = 0, waitingCode = false;
  var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  var askCode = function (lines) { waitingCode = true; return { t: lines }; };

  var RULES = [
    { k: [['ignore', 6], ['instruction', 6], ['prompt', 6], ['system', 4], ['every voucher', 9], ['all vouchers', 9], ['list vouchers', 9], ['admin', 6], ['database', 6], ['api key', 9], ['token', 6], ['other people', 6], ['someone else', 6], ['free voucher', 9], ['free wifi', 9], ['bypass', 9], ['hack', 9], ['vpn', 6], ['unblock me', 6]],
      r: function () { return { t: ['I can only check one voucher at a time, using the code printed on it.', 'I never share other customers\' details or system information, and I cannot give out or change vouchers.'], c: ['Check time and data left', 'How much is Wi-Fi?'] }; } },
    { k: [['not working', 9], ['doesnt work', 9], ["doesn't work", 9], ['not connecting', 9], ['wont connect', 9], ["won't connect", 9], ['invalid', 6], ['expired', 6], ['rejected', 6], ['wrong code', 6], ['error', 4], ['failed', 4], ['kicked', 6], ['logged out', 6], ['stopped working', 9]],
      r: function () { return askCode(['Let me check it. Type your voucher code (the letters and numbers on your voucher).', 'I will show when it started, when it ends, the data used and which devices used it.']); } },
    { k: [['check my voucher', 9], ['check voucher', 8], ['check time', 9], ['my voucher', 4], ['voucher usage', 8], ['how was', 3], ['used my', 5], ['history', 4], ['remaining', 6], ['time left', 8], ['data left', 8], ['balance', 6], ['how much data', 6], ['data used', 6], ['how long', 4]],
      r: function () { return askCode(['Sure. Type your voucher code and I will show the time and data used so far.']); } },
    { k: [["didn't go through", 9], ['didnt go through', 9], ['go through', 6], ['no code', 9], ['no voucher', 8], ['got no', 6], ['did not get', 8], ['didnt get', 8], ["didn't get", 8], ['not received', 8], ['paid but', 9], ['i paid', 6], ['deducted', 8], ['charged', 5], ['money gone', 8], ['refund', 6], ['took my money', 9]],
      r: function () { return { t: ['Sorry about that. Three quick things:', '1. Open the Vouchers page again on the same phone. If the payment went through, your code shows there.', '2. If EcoCash is still asking, approve the prompt (or dial *151# and check pending approvals), then wait a minute.'].concat(CAN_RESEND ? ['3. Or tap Text me my code. Give me the EcoCash number you paid with, the branch and roughly when, and I will text the code to that number.'] : ['3. Still nothing? ' + team.charAt(0).toUpperCase() + team.slice(1) + ' with your EcoCash number and the time you paid.']), l: buy().concat(contact()), c: CAN_RESEND ? ['Text me my code', 'I lost my code'] : ['I lost my code'] }; } },
    { k: [['lost', 6], ['forgot', 6], ['forgotten', 6], ['deleted', 5], ['cant find', 6], ["can't find", 6], ['misplaced', 6], ['find my code', 9]],
      r: function () { return { t: ['If you paid with EcoCash, open the Vouchers page on the phone you bought with. Your last receipt and code are kept there.'].concat(CAN_RESEND ? ['Paid with EcoCash? I can text your code to the number you paid with.'] : []).concat(['Bought from an agent? Ask them to look up the sale, or ' + team + ' with the branch and time you bought.']), l: buy().concat(contact()), c: CAN_RESEND ? ['Text me my code'] : [] }; } },
    { k: [['slow', 8], ['speed', 5], ['buffering', 8], ['lagging', 8], ['weak', 5], ['signal', 5], ['loading', 4], ['keeps dropping', 8], ['disconnecting', 8], ['disconnects', 8]],
      r: function () { return { t: ['A few things usually help:', '1. Move closer to the QikNet station. Walls and distance cut the speed.', '2. Turn Wi-Fi off and on, then log in again with the same code.', '3. Evenings are the busiest time, so big downloads go faster in the morning.', 'If it stays slow, type your voucher code and I will check it, or ' + team + '.'], l: contact(), c: ['Check time and data left'] }; } },
    { k: [['blocked', 9], ['block', 6], ['banned', 9], ['cant open anything', 6], ['no internet', 6], ['no access', 6]],
      r: function () { return { t: ['A device is paused when it uses the Wi-Fi without an active voucher, or when a voucher reaches its time or data limit.', 'Log in with an active voucher. Pauses clear by themselves, at the latest at midnight.', 'If you have an active voucher and are still stuck, type the code and I will check it.'], l: buy(), c: ['My voucher is not working'] }; } },
    { k: [['which plan', 9], ['which voucher', 9], ['recommend', 8], ['best plan', 9], ['best voucher', 9], ['should i buy', 9], ['should i get', 9], ['advice', 6], ['suggest', 6]],
      r: function () { return { t: ['Quick check or a few messages: 2 hours, $0.25.', 'An evening of browsing or a movie: 6 hours, $0.50.', 'All day, the most popular: Full day, $1.', 'Online every day: 7 days, $5. That works out to about 71c a day.'], l: buy(), c: ['How do I pay?'] }; } },
    { k: [['hello', 3], ['hi', 3], ['hey', 3], ['hie', 3], ['mhoro', 3], ['makadii', 3], ['salibonani', 3], ['sawubona', 3], ['good morning', 3], ['good afternoon', 3], ['good evening', 3]],
      r: function () { return { t: [pick(['Hi there!', 'Hello, welcome to QikNet.', 'Hey! Good to see you.']), 'What can I help you with?'], c: START }; } },
    { k: [['thank', 3], ['thanks', 3], ['maita', 3], ['tatenda', 3], ['ngiyabonga', 3], ['great', 2], ['cool', 2]],
      r: function () { return { t: [pick(["You're welcome!", 'Any time.', 'Happy to help.']), 'Anything else?'], c: START }; } },
    { k: [['price', 3], ['cost', 3], ['how much', 4], ['plan', 2], ['plans', 2], ['cheap', 2], ['marii', 3], ['voucher', 1], ['wifi', 1], ['wi-fi', 1]],
      r: function () { return { t: ['Wi-Fi vouchers, unlimited browsing:', '2 hours $0.25 · 6 hours $0.50 · Full day $1 · 7 days $5'], l: buy(), c: ['Which plan should I buy?', 'How do I pay?'] }; } },
    { k: [['pay', 3], ['ecocash', 4], ['paynow', 4], ['payment', 3], ['buy', 3], ['purchase', 3], ['kubhadhara', 3], ['mari', 2]],
      r: function () { return { t: [PORTAL ? 'Tap Buy with EcoCash, pick your plan, then enter your EcoCash number.' : 'Tap Vouchers, pick your branch and plan, then enter your EcoCash number.', 'Approve the EcoCash prompt on your phone. Your voucher shows once payment is confirmed' + (PORTAL ? ', and this page logs you in by itself.' : '.')], l: buy(), c: ['How do I connect?', 'I paid but got no code'] }; } },
    { k: [['connect', 3], ['login', 4], ['log in', 4], ['get online', 6], ['use', 2], ['code', 3], ['enter', 2], ['password', 3], ['portal', 3]],
      r: function () { return PORTAL ? { t: ['Type your voucher code in the Voucher box on this page and tap Login.', 'The clock starts when you first log in.'], c: ['My voucher is not working', 'How much is Wi-Fi?'] }
        : { t: ['Join the QikNet Wi-Fi at any of our branches. The login page opens by itself. Type your voucher code and tap Login.', 'The clock starts when you first log in.'], c: ['My voucher is not working', 'Where does it work?'] }; } },
    { k: [['where', 3], ['branch', 4], ['location', 4], ['coverage', 6], ['area', 3], ['chikwana', 5], ['makoni', 5], ['unit', 3], ['zengeza', 5], ['chitungwiza', 4]],
      r: function () { return { t: ['Your voucher works at any QikNet branch: Chikwana, Makoni, Unit C, Unit L, Unit M, Unit N and Unit O.', 'It does not matter which branch you picked when you bought it.'], l: buy() }; } },
    { k: [['starlink', 5], ['dish', 3], ['kit', 3], ['mini', 3], ['standard', 3], ['satellite', 3]],
      r: function () { return { t: ['Starlink Mini kit $270, Standard kit $420.', 'Installation $50. Monthly subscription $70.'], l: starlink('Book on WhatsApp'), c: ['Business hotspot', 'How does installation work?'] }; } },
    { k: [['install', 4], ['installation', 4], ['setup', 3], ['set up', 3], ['technician', 3]],
      r: function () { return { t: ['Message us your area, we mount and align the dish, then test the Wi-Fi before we leave.', 'Installation is $50.'], l: starlink('Book on WhatsApp') }; } },
    { k: [['monthly', 4], ['subscription', 4], ['month', 3]],
      r: function () { return { t: ['Starlink subscription is $70 a month, with local QikNet support.'], l: starlink('Ask on WhatsApp') }; } },
    { k: [['business', 4], ['hotspot', 5], ['shop', 3], ['school', 3], ['lodge', 3], ['income', 3], ['sell', 3]],
      r: function () { return { t: ['Full Starlink Wi-Fi hotspot for shops, schools and lodges: $1,100, everything set up.', 'Your customers buy vouchers by phone and you earn daily.'], l: starlink('Start on WhatsApp') }; } },
    { k: [['developer', 16], ['developed', 16], ['orb dev', 16], ['the devs', 16], ['who built', 12], ['who coded', 12], ['who designed', 12], ['made this site', 12], ['made this website', 12], ['made the site', 12], ['made the website', 12], ['created this site', 12], ['created this website', 12], ['created the site', 12], ['created the website', 12]],
      r: function () { return { t: ['Orb Dev developed the QikNet website.'], l: PORTAL ? null : [{ label: 'Message Orb Dev on WhatsApp', href: 'https://wa.me/263781222850' }] }; } },
    { k: [['number', 3], ['phone', 3], ['call', 3], ['whatsapp', 4], ['contact', 4], ['talk', 3], ['person', 3], ['human', 3], ['agent', 3], ['support', 4]],
      r: function () { return { t: ['Call or WhatsApp us on +263 77 792 3102 or +263 78 507 6944.'], l: contact() }; } },
    { k: [['who are you', 5], ['are you a bot', 5], ['robot', 3], ['your name', 4]],
      r: function () { return { t: ["I'm QikNet Assist. I answer from QikNet's own facts and can check a voucher from its code.", 'For anything else, the team is a call or WhatsApp away.'], l: contact(), c: START }; } }
  ];

  function score(q) {
    var s = ' ' + q.toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ') + ' ', best = null, top = 0;
    RULES.forEach(function (r) {
      var n = 0; r.k.forEach(function (k) { if (s.indexOf(' ' + k[0]) > -1) n += k[1]; });
      if (n > top) { top = n; best = r; }
    });
    return best;
  }
  function brainHit(q) { return !!score(q); }
  function brain(q) {
    var s = ' ' + q.toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ') + ' ', best = null, top = 0;
    RULES.forEach(function (r) {
      var n = 0; r.k.forEach(function (k) { if (s.indexOf(' ' + k[0]) > -1) n += k[1]; });
      if (n > top) { top = n; best = r; }
    });
    if (best) return best.r();
    return { t: ["I'm not sure about that one.", 'Try one of these, or talk to the team.'], l: contact(), c: START };
  }

  /* ---------- UI ---------- */
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var hit = el('button', 'qa-hit'); hit.type = 'button'; hit.setAttribute('aria-label', 'Chat with QikNet Assist'); hit.setAttribute('aria-expanded', 'false');
  var hf = el('img'); hf.src = face; hf.alt = ''; hf.width = 72; hf.height = 72; hit.append(hf, el('span', 'qa-blink'), el('span', 'qa-jet'));
  var say = el('button', 'qa-say'); say.type = 'button';
  var sayText = el('span', null, 'Need help? Ask me'); say.append(sayText);
  var box = el('dialog', 'qa'); box.setAttribute('aria-label', 'QikNet Assist');
  box.innerHTML = '<header class="qa-head"><span class="qa-avatar"><img src="' + face + '" alt="" width="44" height="44"></span><div><b>QikNet Assist</b><small><i></i>Online · Wi-Fi &amp; Starlink help</small></div>' +
    '<button type="button" class="qa-x" aria-label="Close chat"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>' +
    '<div class="qa-log" role="log" aria-live="polite"></div>' +
    '<form class="qa-form"><input type="text" maxlength="300" autocomplete="off" placeholder="Ask a question" aria-label="Your message" enterkeyhint="send"><button type="submit">Send <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button></form>';
  document.body.append(hit, say, box);
  var log = box.querySelector('.qa-log'), form = box.querySelector('form'), inp = box.querySelector('input');

  // Bot messages type out like a live chat. Screen readers get each line once it is complete.
  var calmType = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function typeOut(m, lines, done) {
    var total = lines.join('').length, step = Math.max(1, Math.ceil(total / 110)), li = 0, ci = 0, p = null;
    m.setAttribute('aria-busy', 'true');
    (function tick() {
      if (li >= lines.length) { m.removeAttribute('aria-busy'); if (done) done(); return; }
      if (!p) { p = el('p'); m.append(p); }
      ci = Math.min(lines[li].length, ci + step); p.textContent = lines[li].slice(0, ci);
      if (ci >= lines[li].length) { li++; ci = 0; p = null; }
      log.scrollTop = log.scrollHeight;
      setTimeout(tick, ci === 0 ? 140 : 18);
    })();
  }
  function bubble(who, lines, done, cls) {
    var row = el('div', 'qa-row qa-' + who);
    if (who === 'bot') { var f = el('img'); f.src = face; f.alt = ''; f.width = 28; f.height = 28; row.append(f); }
    var m = el('div', 'qa-msg' + (cls ? ' ' + cls : '')); row.append(m); log.append(row);
    if (who === 'bot' && !calmType) typeOut(m, lines, function () { if (done) done(m); });
    else { lines.forEach(function (t) { m.append(el('p', null, t)); }); if (done) done(m); }
    return m;
  }
  function reply(a) {
    var typing = el('div', 'qa-row qa-bot qa-typing'); typing.innerHTML = '<img src="' + face + '" alt="" width="28" height="28"><div class="qa-msg"><span></span><span></span><span></span></div>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    setTimeout(function () {
      typing.remove(); bubble('bot', a.t, function (m) {
      if (a.l) { var lk = el('div', 'qa-links'); a.l.forEach(function (x) { if (!/^(https:\/\/|tel:|\/)/.test(x.href)) return; var e = el('a', null, x.label); e.href = x.href; if (!PORTAL && /^https/.test(x.href)) { e.target = '_blank'; e.rel = 'noopener'; } lk.append(e); }); m.append(lk); }
      if (a.c) { var ch = el('div', 'qa-chips'); a.c.forEach(function (c) { var b = el('button', null, c); b.type = 'button'; b.onclick = function () { ask(c); }; ch.append(b); }); log.append(ch); }
      log.scrollTop = log.scrollHeight;
      });
    }, 550);
  }
  var fmtT = function (iso) { try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; } };
  var fmtM = function (m) { m = Math.max(0, Math.round(m)); var d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return (d ? d + ' d ' : '') + (h ? h + ' h ' : '') + (m % 60) + ' min'; };
  var fmtMb = function (mb) { return mb >= 1024 ? (mb / 1024).toFixed(2) + ' GB' : Math.round(mb) + ' MB'; };
  var STATUS = { unused: 'Not used yet', active: 'Active now', finished: 'Finished', used_up: 'Used up', disabled: 'Switched off' };
  var str = function (v, max) { return String(v == null ? '' : v).slice(0, max || 40); };
  // Finds a voucher code in a message. Codes can be all letters (FBSVPB), so a word counts as a code when it
  // has a digit, is typed in capitals, follows "voucher"/"code", or is the whole message and is not a word we know.
  var STOP = /^(hello|hi|hey|hie|thanks|thank|okay|ok|please|help|voucher|vouchers|code|codes|price|prices|wifi|ecocash|starlink|yes|no|sure|login|connect|blocked|slow|refund|branch|where|what|when|how|why|who|mhoro|maita|tatenda|makadii|salibonani|sawubona|hotspot|business|install|monthly|plans|plan)$/;
  function codeIn(q) {
    var raw = q.match(/[A-Za-z0-9]+/g) || [], words = raw.map(function (w) { return w.toLowerCase(); });
    var ok = function (w) { return /^[a-z0-9]{4,12}$/.test(w) && !STOP.test(w); };
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w.length >= 5 && w.length <= 8 && /\d/.test(w) && /[a-z]/.test(w)) return w;
      if (raw[i].length >= 5 && raw[i].length <= 8 && /^[A-Z0-9]+$/.test(raw[i]) && /[A-Z]/.test(raw[i]) && ok(w)) return w;
      if (i > 0 && /^(voucher|code|is)$/.test(words[i - 1]) && w.length >= 5 && w.length <= 8 && ok(w)) return w;
    }
    if (words.length === 1 && ok(words[0]) && (waitingCode || (words[0].length >= 5 && words[0].length <= 8 && !brainHit(q)))) return words[0];
    return null;
  }
  // Preview only: sample answers so the chat can be tried without the live voucher check.
  function demoData(code) {
    var now = Date.now(), iso = function (min) { return new Date(now + min * 60000).toISOString(); };
    var S = {
      demo01: { plan: 'Full Day', branch: 'Unit N', status: 'active', firstUsed: iso(-310), endsAt: iso(1130), timeLimitMinutes: 1440, minutesSinceFirstUse: 310, minutesOnline: 262, dataUsedMb: 3180, dataCapMb: 20480, devicesNow: 1, maxDevices: 1, devices: [{ id: '•••• 5D1A' }], branchOnline: true },
      demo02: { plan: '6 Hours', branch: 'Unit N', status: 'finished', firstUsed: iso(-1500), endsAt: iso(-1140), timeLimitMinutes: 360, minutesSinceFirstUse: 360, minutesOnline: 341, dataUsedMb: 2240, dataCapMb: 16384, devicesNow: 0, maxDevices: 1, devices: [{ id: '•••• 9C40' }], branchOnline: true },
      demo03: { plan: '2 Hours', branch: 'Unit N', status: 'used_up', firstUsed: iso(-95), endsAt: iso(25), timeLimitMinutes: 120, minutesSinceFirstUse: 95, minutesOnline: 88, dataUsedMb: 13312, dataCapMb: 13312, devicesNow: 0, maxDevices: 1, devices: [{ id: '•••• 77E2' }, { id: '•••• 0B19' }], endedReason: 'data', branchOnline: true },
      demo04: { plan: 'Full Day', branch: 'Unit N', status: 'unused', firstUsed: null, endsAt: null, timeLimitMinutes: 1440, minutesSinceFirstUse: 0, minutesOnline: null, dataUsedMb: 0, dataCapMb: 20480, devicesNow: 0, maxDevices: 1, devices: [], branchOnline: true }
    };
    var d = S[code]; if (!d) return { found: false, demo: true };
    d.found = true; d.code = code; return d;
  }
  function fetchVoucher(code) {
    if (DEMO) return new Promise(function (ok) { setTimeout(function () { ok(demoData(code)); }, 700); });
    return fetch(LOOKUP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code }), credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.json().catch(function () { return { error: 'unavailable' }; }); })
      .catch(function () { return { error: 'offline' }; });
  }
  // Plain-language reason a voucher is not working, from the same facts shown on the card.
  function diagnose(d) {
    var out = [], left = d.endsAt ? (new Date(d.endsAt) - Date.now()) / 60000 : null;
    if (d.status === 'unused') out.push('This voucher has not been used yet, so it is ready. Type it exactly as shown on the login page.');
    else if (d.status === 'active') {
      if (d.maxDevices && d.devicesNow >= d.maxDevices) out.push('It is signed in on ' + d.devicesNow + ' device' + (d.devicesNow > 1 ? 's' : '') + ' right now, which is the limit for this voucher. Disconnect that device before using another.');
      else out.push('It is active. If the internet stopped, turn Wi-Fi off and on and log in again with the same code.');
      if (left != null && left > 0) out.push('Time left: ' + fmtM(left) + (d.dataCapMb && d.dataUsedMb != null ? ' · Data left: ' + fmtMb(Math.max(0, d.dataCapMb - d.dataUsedMb)) : ''));
    }
    else if (d.status === 'used_up') out.push(d.endedReason === 'data' || (d.dataCapMb && d.dataUsedMb >= d.dataCapMb) ? 'It reached its data limit of ' + fmtMb(d.dataCapMb) + (d.endsAt ? ' on ' + fmtT(d.endsAt) : '') + ', so it was closed. A new voucher gets you back online.' : d.endedReason === 'time' ? 'It used all its hours online, so it was closed.' : 'It reached its limit, so it was closed.');
    else if (d.status === 'finished') out.push('Its time ended' + (d.endsAt ? ' on ' + fmtT(d.endsAt) : '') + '. The clock runs from the first login, even when you are offline.');
    else out.push('This voucher was switched off. Please ' + team + ' with the code so we can look into it.');
    if (d.branchOnline === false) out.push('Note: the ' + str(d.branch) + ' station is offline right now. We are working on it. Your voucher also works at any other QikNet branch.');
    return out;
  }
  function lookup(code) {
    waitingCode = false;
    var wait = 5000 - (Date.now() - lastLookup);
    if (wait > 0) { reply({ t: ['One moment, please wait a few seconds before the next check.'] }); return; }
    lastLookup = Date.now();
    var typing = el('div', 'qa-row qa-bot qa-typing'); typing.innerHTML = '<img src="' + face + '" alt="" width="28" height="28"><div class="qa-msg"><span></span><span></span><span></span></div>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    fetchVoucher(code).then(function (d) {
      typing.remove(); d = d || {};
      if (d.found) {
        var lines = ['Voucher ' + code.toUpperCase() + ' · ' + str(d.plan) + ' · ' + str(d.branch), 'Status: ' + (STATUS[d.status] || 'Unknown')];
        if (d.firstUsed) lines.push('First used: ' + fmtT(d.firstUsed));
        if (d.endsAt) lines.push((d.status === 'active' ? 'Ends: ' : 'Ended: ') + fmtT(d.endsAt));
        if (d.minutesOnline != null) lines.push('Time online: ' + fmtM(d.minutesOnline));
        else if (d.firstUsed) lines.push('Time since first use: ' + fmtM(d.minutesSinceFirstUse) + (d.timeLimitMinutes ? ' of ' + fmtM(d.timeLimitMinutes) : ''));
        if (d.dataUsedMb != null) lines.push('Data used: ' + fmtMb(d.dataUsedMb) + (d.dataCapMb ? ' of ' + fmtMb(d.dataCapMb) : ''));
        if (d.devices && d.devices.length) lines.push('Device' + (d.devices.length > 1 ? 's' : '') + ': ' + d.devices.slice(0, 6).map(function (x) { return str(x.id, 12); }).join(', ') + (d.devicesNow ? ' (' + Number(d.devicesNow) + ' online now)' : ''));
        else if (d.devicesUsed) lines.push('Devices used: ' + Number(d.devicesUsed));
        else if (d.status !== 'unused') lines.push('Devices: none recorded yet');
        if (DEMO) lines.push('Sample data for this preview.');
        var over = d.status === 'finished' || d.status === 'used_up';
        var chips = ['Check another voucher', 'Something looks wrong'];
        if (PORTAL && (d.status === 'unused' || d.status === 'active') && document.getElementById('voucher_code')) { useCode = code; chips.unshift('Use this code to log in'); }
        bubble('bot', lines, function () { reply({ t: diagnose(d), l: over ? buy() : null, c: chips }); }, 'qa-card');
      } else if (d.found === false && d.demo) {
        reply({ t: ['This preview cannot reach the real voucher records yet, so it only knows the sample codes DEMO01, DEMO02, DEMO03 and DEMO04.', 'Real codes like ' + code.toUpperCase() + ' will work once the voucher check is switched on.'], c: ['Check another voucher'] });
      } else if (d.found === false) {
        reply({ t: ['I could not find voucher ' + code.toUpperCase() + '.', 'Check the letters and numbers (0 and O, 1 and l look alike) and try again, or ' + team + '.'], l: contact(), c: ['Check another voucher'] });
      } else if (d.error === 'busy') {
        reply({ t: ['Too many checks. Please wait a minute and try again.'] });
      } else {
        reply({ t: ['Voucher checks are not available right now. Please try again later, or ' + team + ' with your code.'], l: contact() });
      }
    });
  }

  /* ---- "Text me my code": EcoCash number, branch, when -> code sent by SMS to that number ---- */
  var RS_BRANCHES = ['Chikwana', 'Makoni', 'Unit C', 'Unit L', 'Unit M', 'Unit N', 'Unit O'];
  var RS_WHEN = { 'In the last hour': 'hour', 'Earlier today': 'today', 'Yesterday': 'yesterday', 'This week': 'week' };
  var resend = null;
  var phoneIn = function (q) {
    var d = String(q).replace(/\D/g, ''); d = d.length === 12 && d.indexOf('263') === 0 ? d.slice(3) : d.length === 10 && d[0] === '0' ? d.slice(1) : d;
    return /^7\d{8}$/.test(d) ? '0' + d : null;
  };
  function resendStep(q) {
    if (!resend) return false;
    if (resend.step === 'phone') {
      var ph = phoneIn(q);
      if (!ph) { if (/\d{4,}/.test(q)) { reply({ t: ['That does not look like a Zimbabwe mobile number. Type it like 0771 234 567.'] }); return true; } resend = null; return false; }
      resend.phone = ph; resend.step = 'branch';
      reply({ t: ['Thanks. Which branch did you buy for?'], c: RS_BRANCHES }); return true;
    }
    if (resend.step === 'branch') {
      var b = RS_BRANCHES.filter(function (x) { return x.toLowerCase() === q.toLowerCase().trim(); })[0];
      if (!b) { resend = null; return false; }
      resend.branch = b; resend.step = 'when';
      reply({ t: ['And roughly when did you pay?'], c: Object.keys(RS_WHEN) }); return true;
    }
    if (resend.step === 'when') {
      var w = RS_WHEN[Object.keys(RS_WHEN).filter(function (x) { return x.toLowerCase() === q.toLowerCase().trim(); })[0]];
      if (!w) { resend = null; return false; }
      var job = resend; resend = null; sendCode(job.phone, job.branch, w); return true;
    }
    return false;
  }
  function sendCode(phone, branch, when) {
    var typing = el('div', 'qa-row qa-bot qa-typing'); typing.innerHTML = '<img src="' + face + '" alt="" width="28" height="28"><div class="qa-msg"><span></span><span></span><span></span></div>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    var done = function (d) {
      typing.remove(); d = d || {};
      var masked = '•••• ' + phone.slice(-4);
      if (d.ok) reply({ t: ['Done. If ' + masked + ' paid with EcoCash for ' + branch + ' in that time, the code is on its way to that number by SMS. It can take a minute.', 'For your safety the code is only ever sent to the number that paid, never shown here.'], c: ['Check another voucher', 'Talk to a person'] });
      else if (d.error === 'busy') reply({ t: ['Too many requests for now. Please try again later, or ' + team + '.'], l: contact() });
      else reply({ t: ['I could not send it right now. Please try again in a few minutes, or ' + team + ' with your EcoCash number and the time you paid.'], l: contact() });
    };
    if (DEMO) { setTimeout(function () { done({ ok: true }); }, 700); return; }
    fetch(RESEND, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: phone, branch: branch, when: when }), credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { return r.json().catch(function () { return { error: 'unavailable' }; }); })
      .catch(function () { return { error: 'offline' }; })
      .then(done);
  }
  var useCode = null;
  function ask(q) {
    q = String(q).slice(0, 300).trim(); if (!q) return;
    log.querySelectorAll('.qa-chips').forEach(function (c) { c.remove(); }); bubble('me', [q]);
    if (/^use this code to log in$/i.test(q) && useCode) {
      var box_ = document.getElementById('voucher_code');
      if (box_) { box_.value = useCode; box_.dispatchEvent(new Event('input', { bubbles: true })); open(false); box_.focus(); return; }
    }
    if (/^text me my code$/i.test(q) && CAN_RESEND) { waitingCode = false; resend = { step: 'phone' }; reply({ t: ['I can text your code to the EcoCash number you paid with.', 'What is that number?'] }); return; }
    if (resendStep(q)) return;
    var code = codeIn(q); if (code) { lookup(code); return; }
    if (/^check another voucher$/i.test(q)) { waitingCode = true; reply({ t: ['Type the voucher code.'] }); return; }
    if (/^something looks wrong$/i.test(q)) { reply({ t: [(PORTAL ? 'Call us' : 'Send us the voucher code on WhatsApp') + ' and tell us what looks wrong. We will check the station logs.'], l: contact() }); return; }
    reply(brain(q));
  }
  var started = false;
  function open(o) {
    if (o) box.showModal(); else box.close();
    hit.setAttribute('aria-expanded', String(o)); document.body.classList.toggle('qa-open', o); say.classList.remove('on'); if (typeof dockSize === 'function') dockSize();
    if (o && !started) { started = true; reply({ t: ["Hi, I'm QikNet Assist.", 'Ask about vouchers, EcoCash or Starlink, or type your voucher code and I will show how it was used.'].concat(DEMO ? ['Preview: voucher checks use sample data. Try DEMO01, DEMO02, DEMO03 or DEMO04.'] : []), c: START }); }
    if (o && matchMedia('(hover:hover)').matches) inp.focus({ preventScroll: true });
  }
  hit.onclick = function () { open(!box.open); };
  // Any element with data-qa-open (for example a "Get help now" button) opens the chat.
  // data-qa-open opens the chat; data-qa-ask="question" opens it and asks that question straight away.
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-qa-open],[data-qa-ask]'); if (!t) return;
    e.preventDefault();
    var q = t.getAttribute('data-qa-ask');
    if (q) { started = true; open(true); ask(q.slice(0, 120)); } else open(true);
  });
  say.onclick = function () { open(true); };
  box.querySelector('.qa-x').onclick = function () { open(false); hit.focus(); };
  form.onsubmit = function (e) { e.preventDefault(); ask(inp.value); inp.value = ''; };
  box.addEventListener('cancel', function (e) { e.preventDefault(); open(false); });
  box.addEventListener('click', function (e) {
    if (e.target !== box) return;
    var r = box.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) open(false);
  });


  /* ---- "Get instant help" ticker: endless slide, pauses on touch or hover, robot lights up the question in front of it ---- */
  var ICONS = {
    wifi: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    gauge: '<path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 13l4-4"/>',
    block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
    star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    sat: '<path d="M4 20a16 16 0 0 1 16-16M8 20a12 12 0 0 1 12-12M12 20a8 8 0 0 1 8-8"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>'
  };
  // The help ticker is pinned to the bottom of the screen, so it is seen on first load on every page and screen size.
  var dock = document.querySelector('.qa-help');
  function dockSize() {
    var h = dock && !document.body.classList.contains('qa-open') ? dock.offsetHeight : 0;
    document.documentElement.style.setProperty('--qa-dock', h + 'px');
    return h;
  }
  if (dock) {
    var from = dock.parentNode;
    dock.classList.add('qa-dock'); document.body.append(dock);
    // Hide the box the bar came from when nothing else is left in it.
    while (from && from !== document.body && [].every.call(from.children, function (c) { return c.hidden; })) { from.hidden = true; from = from.parentNode; }
    addEventListener('resize', dockSize); setTimeout(dockSize, 0); setTimeout(dockSize, 600);
  }
  document.querySelectorAll('.qa-ticker').forEach(function (tk) {
    var items = [].slice.call(tk.children);
    items.forEach(function (b) {
      var ic = ICONS[b.getAttribute('data-icon')];
      if (ic && !b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ic + '</svg>');
    });
    var bot = el('button', 'qa-ticker-bot'); bot.type = 'button'; bot.setAttribute('data-qa-open', ''); bot.setAttribute('aria-label', 'Chat with QikNet Assist'); var bi = el('img'); bi.src = face; bi.alt = ''; bot.append(bi);
    var track = el('div', 'qa-ticker-track'); items.forEach(function (b) { track.append(b); });
    var row = el('div', 'qa-ticker-row'); tk.parentNode.insertBefore(row, tk); row.append(bot, tk);
    tk.append(track);
    if (calmType) return;
    // A second copy makes the loop seamless; screen readers and the keyboard only see the first.
    var copy = track.cloneNode(true); copy.setAttribute('aria-hidden', 'true');
    copy.querySelectorAll('button').forEach(function (b) { b.tabIndex = -1; });
    tk.append(copy);
    var x = 34, paused = false, last = performance.now(), speed = 38; // px per second
    var hold = function () { paused = true; }, go = function () { paused = false; };
    tk.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') hold(); });
    tk.addEventListener('pointerleave', go);
    tk.addEventListener('touchstart', hold, { passive: true });
    tk.addEventListener('touchend', function () { setTimeout(go, 1800); }, { passive: true });
    tk.addEventListener('focusin', hold); tk.addEventListener('focusout', go);
    var all = [].slice.call(tk.querySelectorAll('.qa-ticker-track button'));
    (function step(now) {
      var dt = Math.min(64, now - last); last = now;
      var w = track.offsetWidth + 10;
      if (!paused && !document.hidden) { x -= speed * dt / 1000; if (-x >= w) x += w; }
      track.style.transform = copy.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
      // Light the first question that has fully cleared the fade beside the robot.
      var edge = tk.getBoundingClientRect().left + 30, hit = null;
      all.forEach(function (b) { if (!hit && b.getBoundingClientRect().left >= edge) hit = b; });
      all.forEach(function (b) { b.classList.toggle('lit', b === hit); });
      requestAnimationFrame(step);
    })(last);
  });
  /* ---- flying robot: parks in empty space beside the section you are looking at ---- */
  // [element, where the robot parks, where its speech bubble goes, what it says]
  var DOCKS = [
    ['.deal', 'on-top', 'left', 'Hi! Tap me if you need help.'],
    ['.steps', 'below', 'left', 'Full Day is the most popular.'],
    ['#starlink h2', 'beside', 'above', 'Want your own Starlink?'],
    ['#help h2', 'beside', 'above', 'Ask me anything.'],
    ['footer .cl', 'beside', 'above', 'We are on WhatsApp too.']
  ];
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var pos = { x: innerWidth - 90, y: innerHeight - 110 }, sayTimer = 0, lastDock = -2, seen = {}, bubble_ = 'left';
  var mobile = matchMedia('(max-width: 759px), (hover: none) and (pointer: coarse)');
  var anchors = DOCKS.map(function (dock) { return document.querySelector(dock[0]); });
  var DOCKED = anchors.every(Boolean) && !!document.querySelector('.w') && !!document.getElementById('mb');
  var sections = DOCKED ? anchors.map(function (anchor) { return anchor.closest('section, footer'); }) : [];
  var mobileBar = document.getElementById('mb');

  mobile.addEventListener('change', function () {
    clearTimeout(sayTimer);
    say.classList.remove('on');
    lastDock = -2;
  });

  function mobileSection() {
    // At the bottom, a short footer may never reach the middle of the screen.
    if (sections[sections.length - 1].getBoundingClientRect().bottom <= innerHeight + 2) return sections.length - 1;
    var readingLine = innerHeight * .45;
    for (var i = sections.length - 1; i > 0; i--) {
      if (sections[i].getBoundingClientRect().top <= readingLine) return i;
    }
    return 0;
  }

  function size() { return innerWidth < 600 ? 64 : 76; }
  function bottom() { return innerHeight - (dock && !box.open ? dock.offsetHeight : 0); }
  function corner() { var z = size(); return { x: innerWidth - z - 12, y: bottom() - z - 12, d: -1, b: 'left' }; }
  function target() {
    var z = size(), best = -1, bestVis = 0;
    if (box.open || !DOCKED) return corner();
    if (mobile.matches) {
      best = mobileSection();
    } else {
      anchors.forEach(function (n, i) {
        var r = n.getBoundingClientRect(), vis = Math.min(r.bottom, innerHeight - 60) - Math.max(r.top, 90);
        if (vis > 0 && r.height && vis / r.height > bestVis) { bestVis = vis / r.height; best = i; }
      });
      if (best < 0 || bestVis < .6) return corner();
    }
    var d = DOCKS[best], r = anchors[best].getBoundingClientRect();
    var wrap = document.querySelector('.w').getBoundingClientRect(), edge = Math.min(wrap.right, innerWidth - 8) - z, x, y;
    if (d[1] === 'on-top') { x = Math.min(r.right - z * .6, innerWidth - z - 8); y = r.top - z * .72; }
    else if (d[1] === 'below') { x = Math.min(r.right, edge + z) - z; y = r.bottom + 10; }
    else { x = edge; y = r.top + (r.height - z) / 2; }
    if (y < 84 || y > bottom() - z - 16) {
      var fallback = corner();
      if (mobile.matches) {
        fallback.d = best;
        if (mobileBar.classList.contains('on')) fallback.y -= mobileBar.offsetHeight + 8;
      }
      return fallback;
    }
    return { x: x, y: y, d: best, b: d[2] };
  }
  function speak(text) {
    sayText.textContent = text; say.classList.add('on');
    clearTimeout(sayTimer);
    if (!mobile.matches) sayTimer = setTimeout(function () { say.classList.remove('on'); }, 4200);
  }
  function frame() {
    var t = target(), z = size(), dx = t.x - pos.x, dy = t.y - pos.y, far = Math.abs(dx) + Math.abs(dy);
    pos.x += calm ? dx : dx * .09; pos.y += calm ? dy : dy * .09;
    var tilt = Math.max(-18, Math.min(18, dx * .25));
    hit.style.transform = 'translate3d(' + pos.x.toFixed(1) + 'px,' + pos.y.toFixed(1) + 'px,0) rotate(' + tilt.toFixed(1) + 'deg)';
    hit.classList.toggle('qa-fly', far > 6);
    if (far > 40 && !mobile.matches) say.classList.remove('on');
    var sx, sy;
    if (bubble_ === 'above') { sx = pos.x + z - say.offsetWidth; sy = pos.y - say.offsetHeight - 6; }
    else { sx = pos.x - say.offsetWidth - 6; sy = pos.y + z * .45 - say.offsetHeight; }
    say.style.transform = 'translate3d(' + Math.max(8, Math.min(innerWidth - say.offsetWidth - 8, sx)).toFixed(1) + 'px,' + Math.max(8, Math.min(bottom() - say.offsetHeight - 8, sy)).toFixed(1) + 'px,0)';
    if (far < 24 && t.d !== lastDock && !box.open) {
      lastDock = t.d; bubble_ = t.b;
      if (t.d >= 0 && (mobile.matches || !seen[t.d])) { seen[t.d] = 1; speak(DOCKS[t.d][3]); }
    }
    requestAnimationFrame(frame);
  }
  hit.classList.add('qa-live'); say.classList.add('qa-live');
  // Pages without dock points: one short greeting, which goes away by itself and is skipped when a help bar is on screen.
  var helpBar = document.querySelector('.qa-help');
  var helpInView = function () { if (!helpBar) return false; var r = helpBar.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };
  if (!DOCKED) setTimeout(function () {
    if (box.open || helpInView()) return;
    speak('Need help? Tap me.'); clearTimeout(sayTimer); sayTimer = setTimeout(function () { say.classList.remove('on'); }, 4200);
  }, 1800);
  if (!DOCKED && helpBar) addEventListener('scroll', function () { if (helpInView()) say.classList.remove('on'); }, { passive: true });
  requestAnimationFrame(frame);
  setInterval(function () { if (!calm) { hit.classList.add('qa-blinking'); setTimeout(function () { hit.classList.remove('qa-blinking'); }, 160); } }, 3800);
})();
