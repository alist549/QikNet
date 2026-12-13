// Keep each hotspot on the same holiday schedule in Zimbabwe (UTC+2).
(function () {
  const labels = {
    holidays: 'Happy holidays', christmas: 'Merry Christmas!', newYear: 'Happy New Year!',
    lunar: 'Happy Lunar New Year!', easter: 'Happy Easter!', valentine: 'Happy Valentine’s Day!',
    independence: 'Happy Independence Day!', earth: 'Happy Earth Day!', africa: 'Happy Africa Day!', youth: 'Happy National Youth Day!',
    workers: 'Happy Workers’ Day!', heroes: 'Honouring our heroes', defence: 'Defence Forces Day',
    unity: 'Happy National Unity Day!', boxing: 'Happy Boxing Day!', heritage: 'Happy Munhumutapa Day!',
    goodFriday: 'Blessed Good Friday', easterSaturday: 'Happy Easter Saturday!', easterMonday: 'Happy Easter Monday!'
  };
  const dayMs = 86400000;
  const fixed = { '1-1': 'newYear', '2-14': 'valentine', '4-18': 'independence',
    '4-22': 'earth', '5-25': 'africa', '12-25': 'christmas', '12-26': 'boxing', '12-22': 'unity', '2-21': 'youth', '5-1': 'workers' };

  // Gregorian Easter (Meeus/Jones/Butcher), as a day number counted from March 1.
  function easterDayInMarch(year) {
    const cycle = year % 19;
    const century = Math.floor(year / 100);
    const withinCentury = year % 100;
    const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
    const epact = (19 * cycle + century - Math.floor(century / 4) - correction + 15) % 30;
    const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4)
      - epact - withinCentury % 4) % 7;
    const adjustment = Math.floor((cycle + 11 * epact + 22 * weekday) / 451);
    return 22 + epact + weekday - 7 * adjustment;
  }

  function occasionOn(date) {
    const month = date.getUTCMonth() + 1;
    const day = date.getUTCDate();
    const fixedHoliday = fixed[month + '-' + day];
    if (month === 3 || month === 4) {
      const offset = day + (month === 4 ? 31 : 0) - easterDayInMarch(date.getUTCFullYear());
      const easter = ['goodFriday', 'easterSaturday', 'easter', 'easterMonday'][offset + 2];
      if (easter) return fixedHoliday ? fixedHoliday + '+' + easter : easter;
    }
    // Heroes' Day is the second Monday in August; Defence Forces Day follows.
    if (month === 8 && date.getUTCDay() === 1 && day >= 8 && day <= 14) return 'heroes';
    if (month === 8 && date.getUTCDay() === 2 && day >= 9 && day <= 15) return 'defence';
    // Zimbabwe Statutory Instrument 148 of 2026.
    if (month === 9 && day === 15 && date.getUTCFullYear() >= 2026) return 'heritage';
    // Some ICU versions put the 2027 new moon a day late. Use the published date:
    // https://www.hko.gov.hk/en/gts/time/calendar/pdf/files/2027e.pdf
    if (date.getUTCFullYear() === 2027 && month === 2 && (day === 6 || day === 7)) {
      return day === 6 ? 'lunar' : null;
    }
    // The Chinese lunisolar calendar supplies the changing date each year.
    if ((month === 1 && day >= 21) || month === 2) {
      try {
        const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric', timeZone: 'UTC' });
        if (lunar.resolvedOptions().calendar === 'chinese') {
          const parts = lunar.formatToParts(date);
          if (['month', 'day'].every(type => parts.some(p => p.type === type && p.value === '1'))) return fixedHoliday ? fixedHoliday + '+lunar' : 'lunar';
        }
      } catch { /* Fixed-date occasions also work without the Chinese calendar. */ }
    }
    return fixedHoliday || null;
  }

  function seasonFor(date) {
    // A newer celebration takes priority if holiday windows overlap.
    for (let daysAgo = 0; daysAgo <= 3; daysAgo++) {
      const occasion = occasionOn(new Date(date.getTime() - daysAgo * dayMs));
      if (occasion) return occasion;
    }
    return date.getUTCMonth() === 11 && date.getUTCDate() < 25 ? 'holidays' : 'everyday';
  }

  function confetti() {
    if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shower = document.createElement('div');
    shower.className = 'confetti';
    shower.setAttribute('aria-hidden', 'true');
    const colours = ['#f4ca61', '#1ec7ff', '#ff8299', '#fff'];
    for (let i = 0; i < 40; i++) {
      const piece = document.createElement('i');
      piece.style.left = Math.random() * 100 + '%';
      piece.style.backgroundColor = colours[i % colours.length];
      piece.style.animationDelay = Math.random() * 0.8 + 's';
      piece.style.setProperty('--drift', (Math.random() - 0.5) * 160 + 'px');
      shower.append(piece);
    }
    document.body.appendChild(shower);
    setTimeout(() => shower.remove(), 4400);
  }

  const header = document.querySelector('.network-name');
  const root = document.documentElement;
  const harareOffset = 2 * 60 * 60 * 1000;
  let lastGreeting;
  let timer;
  function update() {
    const now = Date.now();
    const day = new Date(now + harareOffset);
    const season = seasonFor(day);
    if (lastGreeting !== season) {
      lastGreeting = season;
      const occasions = season.split('+');
      root.dataset.season = occasions[0];
      header.textContent = occasions.map(key => labels[key] || 'Wi-Fi').join(' · ');
      if (season === 'newYear') confetti();
    }
    day.setUTCHours(24, 0, 0, 0);
    clearTimeout(timer);
    timer = setTimeout(update, day.getTime() - harareOffset - now + 50);
  }
  update();
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) update(); });
})();
