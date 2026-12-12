/* QikNet Assist for qiknet-wifi.web.app: same face and chat style as qiknet.co.zw,
   answers from this site's facts only (vouchers, EcoCash, Starlink). No network calls. */
(function () {
  var WA = 'https://wa.me/263777923102', WA2 = 'https://wa.me/263785076944';
  var face = 'brand/assist.webp';
  var contact = function () { return [{ label: 'WhatsApp +263 77 792 3102', href: WA }, { label: 'WhatsApp +263 78 507 6944', href: WA2 }]; };
  var buy = [{ label: 'Buy a voucher', href: '/buy' }];
  var START = ['Check my voucher', 'How much is Wi-Fi?', 'How do I pay?', 'Starlink prices'];
  var LOOKUP = window.QIKNET_LOOKUP_URL || '/public/voucher';
  var lastLookup = 0, waitingCode = false;
  var pick = function (a) { return a[Math.floor(Math.random() * a.length)]; };

  var RULES = [
    { k: [['ignore', 6], ['instruction', 6], ['prompt', 6], ['system', 4], ['every voucher', 9], ['all vouchers', 9], ['list vouchers', 9], ['admin', 6], ['database', 6], ['api key', 9], ['token', 6], ['other people', 6], ['someone else', 6]],
      r: function () { return { t: ['I can only check one voucher at a time, using the code printed on it.', 'I never share other customers\' details or system information.'], c: ['Check my voucher', 'How much is Wi-Fi?'] }; } },
    { k: [['check my voucher', 9], ['check voucher', 8], ['my voucher', 4], ['voucher usage', 8], ['how was', 3], ['used my', 5], ['history', 4], ['remaining', 5], ['time left', 6], ['how much data', 6], ['data used', 6]],
      r: function () { waitingCode = true; return { t: ['Sure. Type your voucher code (the 6 letters and numbers on your voucher) and I will check how it has been used.'] }; } },
    { k: [['hello', 3], ['hi', 3], ['hey', 3], ['hie', 3], ['mhoro', 3], ['makadii', 3], ['salibonani', 3], ['sawubona', 3], ['good morning', 3], ['good afternoon', 3], ['good evening', 3]],
      r: function () { return { t: [pick(['Hi there!', 'Hello, welcome to QikNet.', 'Hey! Good to see you.']), 'What can I help you with?'], c: START }; } },
    { k: [['thank', 3], ['thanks', 3], ['maita', 3], ['tatenda', 3], ['ngiyabonga', 3], ['great', 2], ['cool', 2]],
      r: function () { return { t: [pick(["You're welcome!", 'Any time.', 'Happy to help.']), 'Anything else?'], c: START }; } },
    { k: [['price', 3], ['cost', 3], ['how much', 4], ['plan', 2], ['plans', 2], ['cheap', 2], ['marii', 3], ['voucher', 1], ['wifi', 1], ['wi-fi', 1]],
      r: function () { return { t: ['Wi-Fi vouchers, unlimited browsing:', '2 hours $0.25 · 6 hours $0.50 · Full day $1 · 7 days $5'], l: buy, c: ['How do I pay?', 'How do I connect?'] }; } },
    { k: [['pay', 3], ['ecocash', 4], ['paynow', 4], ['payment', 3], ['buy', 3], ['purchase', 3], ['kubhadhara', 3], ['mari', 2]],
      r: function () { return { t: ['Tap Buy voucher, pick your branch and plan, then enter your EcoCash number.', 'Approve the EcoCash prompt on your phone. Your voucher shows once payment is confirmed.'], l: buy, c: ['How do I connect?', "Payment didn't go through"] }; } },
    { k: [['connect', 3], ['login', 4], ['log in', 4], ['use', 2], ['code', 3], ['enter', 2], ['password', 3], ['portal', 3]],
      r: function () { return { t: ['Join your branch QikNet Wi-Fi, open the login page and type your voucher code.', 'The clock starts when you first log in.'], l: [{ label: 'Open login', href: '/login' }], c: ['My voucher is not working', 'Where does it work?'] }; } },
    { k: [['not working', 5], ['doesnt work', 5], ["doesn't work", 5], ['invalid', 4], ['expired', 4], ['problem', 3], ['error', 3], ['slow', 3], ['blocked', 4], ['cant', 2], ["can't", 2], ['help', 1]],
      r: function () { return { t: ['Check you are on the Wi-Fi of the branch you bought for, and type the code exactly as shown.', 'Still stuck? Send us the code on WhatsApp and we will sort it out.'], l: contact() }; } },
    { k: [["didn't go through", 9], ['didnt go through', 9], ['go through', 6], ['no voucher', 5], ['deducted', 5], ['charged', 4], ['money gone', 5], ['refund', 4]],
      r: function () { return { t: ['If EcoCash took the money but no voucher showed, WhatsApp us your EcoCash number and the time you paid.', 'We will send your voucher or fix it.'], l: contact() }; } },
    { k: [['where', 3], ['branch', 4], ['location', 4], ['chikwana', 5], ['makoni', 5], ['unit', 3], ['zengeza', 5], ['chitungwiza', 4]],
      r: function () { return { t: ['QikNet branches: Chikwana, Makoni, Unit C, Unit L, Unit M, Unit N, Unit O and Zengeza 4.', 'A voucher works at the branch you choose when you buy.'], l: buy }; } },
    { k: [['starlink', 5], ['dish', 3], ['kit', 3], ['mini', 3], ['standard', 3], ['satellite', 3]],
      r: function () { return { t: ['Starlink Mini kit $270, Standard kit $420.', 'Installation $50. Monthly subscription $70.'], l: [{ label: 'Book on WhatsApp', href: WA }], c: ['Business hotspot', 'How does installation work?'] }; } },
    { k: [['install', 4], ['installation', 4], ['setup', 3], ['set up', 3], ['technician', 3]],
      r: function () { return { t: ['Message us your area, we mount and align the dish, then test the Wi-Fi before we leave.', 'Installation is $50.'], l: [{ label: 'Book on WhatsApp', href: WA }] }; } },
    { k: [['monthly', 4], ['subscription', 4], ['month', 3]],
      r: function () { return { t: ['Starlink subscription is $70 a month, with local QikNet support.'], l: [{ label: 'Ask on WhatsApp', href: WA }] }; } },
    { k: [['business', 4], ['hotspot', 5], ['shop', 3], ['school', 3], ['lodge', 3], ['income', 3], ['sell', 3]],
      r: function () { return { t: ['Full Starlink Wi-Fi hotspot for shops, schools and lodges: $1,100, everything set up.', 'Your customers buy vouchers by phone and you earn daily.'], l: [{ label: 'Start on WhatsApp', href: WA }] }; } },
    { k: [['number', 3], ['phone', 3], ['call', 3], ['whatsapp', 4], ['contact', 4], ['talk', 3], ['person', 3], ['human', 3], ['agent', 3]],
      r: function () { return { t: ['Call or WhatsApp us on +263 77 792 3102 or +263 78 507 6944.'], l: contact() }; } },
    { k: [['who are you', 5], ['are you a bot', 5], ['robot', 3], ['your name', 4]],
      r: function () { return { t: ["I'm QikNet Assist. I answer from what's on this site.", 'For anything else, the team is on WhatsApp.'], l: contact(), c: START }; } }
  ];

  function brain(q) {
    var s = ' ' + q.toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ') + ' ', best = null, top = 0;
    RULES.forEach(function (r) {
      var n = 0; r.k.forEach(function (k) { if (s.indexOf(' ' + k[0]) > -1) n += k[1]; });
      if (n > top) { top = n; best = r; }
    });
    if (best) return best.r();
    return { t: ["I'm not sure about that one.", 'Try one of these, or ask the team on WhatsApp.'], l: contact(), c: START };
  }

  /* ---------- UI ---------- */
  var el = function (t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  var hit = el('button', 'qa-hit'); hit.type = 'button'; hit.setAttribute('aria-label', 'Chat with QikNet Assist'); hit.setAttribute('aria-expanded', 'false');
  var hf = el('img'); hf.src = face; hf.alt = ''; hf.width = 72; hf.height = 72; hit.append(hf, el('span', 'qa-blink'), el('span', 'qa-jet'));
  var say = el('button', 'qa-say'); say.type = 'button';
  var sayText = el('span', null, 'Need help? Ask me'); say.append(sayText);
  var box = el('section', 'qa'); box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'QikNet Assist');
  box.innerHTML = '<header class="qa-head"><img src="' + face + '" alt="" width="44" height="44"><div><b>QikNet Assist</b><small><i></i>Online · Wi-Fi &amp; Starlink help</small></div>' +
    '<button type="button" class="qa-x" aria-label="Close chat"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>' +
    '<div class="qa-log" role="log" aria-live="polite"></div>' +
    '<form class="qa-form"><input type="text" maxlength="300" autocomplete="off" placeholder="Ask a question" aria-label="Your message" enterkeyhint="send"><button type="submit">Send</button></form>';
  document.body.append(hit, say, box);
  var log = box.querySelector('.qa-log'), form = box.querySelector('form'), inp = box.querySelector('input');

  function bubble(who, lines) {
    var row = el('div', 'qa-row qa-' + who);
    if (who === 'bot') { var f = el('img'); f.src = face; f.alt = ''; f.width = 28; f.height = 28; row.append(f); }
    var m = el('div', 'qa-msg'); lines.forEach(function (t) { m.append(el('p', null, t)); });
    row.append(m); log.append(row); return m;
  }
  function reply(a) {
    var typing = el('div', 'qa-row qa-bot qa-typing'); typing.innerHTML = '<img src="' + face + '" alt="" width="28" height="28"><div class="qa-msg"><span></span><span></span><span></span></div>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    setTimeout(function () {
      typing.remove(); var m = bubble('bot', a.t);
      if (a.l) { var lk = el('div', 'qa-links'); a.l.forEach(function (x) { var e = el('a', null, x.label); e.href = x.href; if (/^https/.test(x.href)) { e.target = '_blank'; e.rel = 'noopener'; } lk.append(e); }); m.append(lk); }
      if (a.c) { var ch = el('div', 'qa-chips'); a.c.forEach(function (c) { var b = el('button', null, c); b.type = 'button'; b.onclick = function () { ask(c); }; ch.append(b); }); log.append(ch); }
      log.scrollTop = log.scrollHeight;
    }, 550);
  }
  var fmtT = function (iso) { try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Harare', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; } };
  var fmtM = function (m) { m = Math.round(m); var h = Math.floor(m / 60); return (h ? h + ' h ' : '') + (m % 60) + ' min'; };
  var fmtMb = function (mb) { return mb >= 1024 ? (mb / 1024).toFixed(2) + ' GB' : Math.round(mb) + ' MB'; };
  var STATUS = { unused: 'Not used yet', active: 'Active now', finished: 'Finished', used_up: 'Used up', disabled: 'Disabled' };
  function codeIn(q) {
    var words = q.toLowerCase().match(/[a-z0-9]+/g) || [];
    for (var i = 0; i < words.length; i++) { var w = words[i]; if (w.length >= 5 && w.length <= 8 && /\d/.test(w) && /[a-z]/.test(w)) return w; }
    if (waitingCode && words.length === 1 && /^[a-z0-9]{4,12}$/.test(words[0])) return words[0];
    return null;
  }
  function lookup(code) {
    waitingCode = false;
    var wait = 5000 - (Date.now() - lastLookup);
    if (wait > 0) { reply({ t: ['One moment, please wait a few seconds before the next check.'] }); return; }
    lastLookup = Date.now();
    var typing = el('div', 'qa-row qa-bot qa-typing'); typing.innerHTML = '<img src="' + face + '" alt="" width="28" height="28"><div class="qa-msg"><span></span><span></span><span></span></div>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    fetch(LOOKUP, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json().catch(function () { return { error: 'unavailable' }; }); })
      .catch(function () { return { error: 'offline' }; })
      .then(function (d) {
        typing.remove();
        if (d.found) {
          var lines = ['Voucher ' + d.code.toUpperCase() + ' · ' + d.plan + ' · ' + d.branch, 'Status: ' + (STATUS[d.status] || d.status)];
          if (d.firstUsed) lines.push('First used: ' + fmtT(d.firstUsed));
          if (d.endsAt) lines.push((d.status === 'active' ? 'Ends: ' : 'Ended: ') + fmtT(d.endsAt));
          if (d.minutesOnline != null) lines.push('Time online: ' + fmtM(d.minutesOnline));
          else if (d.firstUsed) lines.push('Time since first use: ' + fmtM(d.minutesSinceFirstUse) + (d.timeLimitMinutes ? ' of ' + fmtM(d.timeLimitMinutes) : ''));
          if (d.dataUsedMb != null) lines.push('Data used: ' + fmtMb(d.dataUsedMb) + (d.dataCapMb ? ' of ' + fmtMb(d.dataCapMb) : ''));
          if (d.devices && d.devices.length) lines.push('Device' + (d.devices.length > 1 ? 's' : '') + ': ' + d.devices.map(function (x) { return x.id; }).join(', ') + (d.devicesNow ? ' (' + d.devicesNow + ' online now)' : ''));
          else if (d.status !== 'unused') lines.push('Devices: none recorded yet');
          var m = bubble('bot', lines); m.classList.add('qa-card');
          reply({ t: [d.status === 'active' ? 'Enjoy browsing!' : d.status === 'unused' ? 'It is ready to use. Log in on the Wi-Fi with this code.' : 'Need a new one?'], l: d.status === 'unused' ? [{ label: 'Open login', href: '/login' }] : d.status === 'active' ? null : buy, c: ['Check another voucher', 'Something looks wrong'] });
        } else if (d.found === false) {
          reply({ t: ['I could not find voucher ' + code.toUpperCase() + '.', 'Check the letters and numbers and try again, or WhatsApp us.'], l: contact(), c: ['Check another voucher'] });
        } else if (d.error === 'busy') {
          reply({ t: [d.message || 'Too many checks. Please wait a minute and try again.'] });
        } else {
          reply({ t: ['Voucher checks are not available right now. Please try again later, or WhatsApp us your code.'], l: contact() });
        }
      });
  }
  function ask(q) {
    q = String(q).slice(0, 300).trim(); if (!q) return;
    log.querySelectorAll('.qa-chips').forEach(function (c) { c.remove(); }); bubble('me', [q]);
    var code = codeIn(q); if (code) { lookup(code); return; }
    if (/^check another voucher$/i.test(q)) { waitingCode = true; reply({ t: ['Type the voucher code.'] }); return; }
    if (/^something looks wrong$/i.test(q)) { reply({ t: ['Send us the voucher code on WhatsApp and tell us what looks wrong. We will check the logs.'], l: contact() }); return; }
    reply(brain(q));
  }
  var started = false;
  function open(o) {
    box.hidden = !o; hit.setAttribute('aria-expanded', String(o)); document.body.classList.toggle('qa-open', o); say.classList.remove('on');
    if (o && !started) { started = true; reply({ t: ["Hi, I'm QikNet Assist.", 'Ask about vouchers, EcoCash or Starlink, or type your voucher code and I will show how it was used.'], c: START }); }
    if (o && matchMedia('(hover:hover)').matches) inp.focus({ preventScroll: true });
  }
  hit.onclick = function () { open(box.hidden); };
  say.onclick = function () { open(true); };
  box.querySelector('.qa-x').onclick = function () { open(false); hit.focus(); };
  form.onsubmit = function (e) { e.preventDefault(); ask(inp.value); inp.value = ''; };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) open(false); });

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
  function size() { return innerWidth < 600 ? 64 : 76; }
  function corner() { var z = size(); return { x: innerWidth - z - 12, y: innerHeight - z - 12, d: -1, b: 'left' }; }
  function target() {
    var z = size(), best = -1, bestVis = 0;
    if (!box.hidden) return corner();
    DOCKS.forEach(function (d, i) {
      var n = document.querySelector(d[0]); if (!n) return;
      var r = n.getBoundingClientRect(), vis = Math.min(r.bottom, innerHeight - 60) - Math.max(r.top, 90);
      if (vis > 0 && r.height && vis / r.height > bestVis) { bestVis = vis / r.height; best = i; }
    });
    if (best < 0 || bestVis < .6) return corner();
    var d = DOCKS[best], r = document.querySelector(d[0]).getBoundingClientRect();
    var wrap = document.querySelector('.w').getBoundingClientRect(), edge = Math.min(wrap.right, innerWidth - 8) - z, x, y;
    if (d[1] === 'on-top') { x = Math.min(r.right - z * .6, innerWidth - z - 8); y = r.top - z * .72; }
    else if (d[1] === 'below') { x = Math.min(r.right, edge + z) - z; y = r.bottom + 10; }
    else { x = edge; y = r.top + (r.height - z) / 2; }
    if (y < 84 || y > innerHeight - z - 16) return corner();
    return { x: x, y: y, d: best, b: d[2] };
  }
  function speak(text) {
    sayText.textContent = text; say.classList.add('on');
    clearTimeout(sayTimer); sayTimer = setTimeout(function () { say.classList.remove('on'); }, 4200);
  }
  function frame() {
    var t = target(), z = size(), dx = t.x - pos.x, dy = t.y - pos.y, far = Math.abs(dx) + Math.abs(dy);
    pos.x += calm ? dx : dx * .09; pos.y += calm ? dy : dy * .09;
    var tilt = Math.max(-18, Math.min(18, dx * .25));
    hit.style.transform = 'translate3d(' + pos.x.toFixed(1) + 'px,' + pos.y.toFixed(1) + 'px,0) rotate(' + tilt.toFixed(1) + 'deg)';
    hit.classList.toggle('qa-fly', far > 6);
    if (far > 40) say.classList.remove('on');
    var sx, sy;
    if (bubble_ === 'above') { sx = pos.x + z - say.offsetWidth; sy = pos.y - say.offsetHeight - 6; }
    else { sx = pos.x - say.offsetWidth - 6; sy = pos.y + z * .45 - say.offsetHeight; }
    say.style.transform = 'translate3d(' + Math.max(8, sx).toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
    if (far < 24 && t.d !== lastDock && box.hidden) {
      lastDock = t.d; bubble_ = t.b;
      if (t.d >= 0 && !seen[t.d]) { seen[t.d] = 1; speak(DOCKS[t.d][3]); }
    }
    requestAnimationFrame(frame);
  }
  hit.classList.add('qa-live'); say.classList.add('qa-live');
  requestAnimationFrame(frame);
  setInterval(function () { if (!calm) { hit.classList.add('qa-blinking'); setTimeout(function () { hit.classList.remove('qa-blinking'); }, 160); } }, 3800);
})();
