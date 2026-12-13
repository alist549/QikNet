// The homepage follows the visitor's calendar, including tabs left open overnight.
(() => {
  const yearRound = ['EVERYDAY WI-FI', 'across the miles.', '#1ec7ff', '#031127'];
  const occasions = {
    christmas: ['FESTIVE SEASON', 'this Christmas.', '#af2033', '#fff'],
    newYear: ['HAPPY NEW YEAR', 'in the new year.', '#f4ca61', '#271c07'],
    lunar: ['LUNAR NEW YEAR', 'for the new year.', '#ab2637', '#fff'],
    valentine: ["VALENTINE’S DAY", 'with the ones you love.', '#f8a8c1', '#391529'],
    independence: ['INDEPENDENCE DAY', 'across Zimbabwe.', '#236642', '#fff'],
    earth: ['EARTH DAY', 'on one planet.', '#a9d3a0', '#102912'],
    africa: ['AFRICA DAY', 'across Africa.', '#f4c65d', '#291d09']
  };

  function seasonFor(date) {
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if ((month === 12 && day === 31) || (month === 1 && day <= 3)) return 'newYear';
    if (month === 12) return 'christmas';
    const fixed = { '2-14': 'valentine', '4-18': 'independence', '4-22': 'earth', '5-25': 'africa' };
    // Some ICU versions put the 2027 new moon a day late. Use the published date:
    // https://www.hko.gov.hk/en/gts/time/calendar/pdf/files/2027e.pdf
    if (date.getFullYear() === 2027 && month === 2 && (day === 6 || day === 7)) {
      return day === 6 ? 'lunar' : 'everyday';
    }
    // The Chinese lunisolar calendar supplies the changing date each year.
    if ((month === 1 && day >= 21) || month === 2) {
      try {
        const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
        if (lunar.resolvedOptions().calendar === 'chinese') {
          const parts = lunar.formatToParts(date);
          if (['month', 'day'].every(type => parts.some(p => p.type === type && p.value === '1'))) return 'lunar';
        }
      } catch { /* Fixed-date occasions also work without the Chinese calendar. */ }
    }
    return fixed[month + '-' + day] || 'everyday';
  }

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
    document.querySelector('.hero').append(shower);
    setTimeout(() => shower.remove(), 4400);
  }

  const root = document.documentElement;
  let timer;
  function update() {
    const now = new Date();
    const season = seasonFor(now);
    if (root.dataset.season !== season) {
      root.dataset.season = season;
      const [label, line, bg, ink] = occasions[season] || yearRound;
      document.querySelector('.season-label').textContent = label;
      document.querySelector('.season-line').textContent = line;
      document.querySelector('.hero-label').textContent =
        season === 'christmas' || season === 'everyday' ? 'QIKNET WI-FI' : label;
      root.style.setProperty('--season-fill', bg);
      root.style.setProperty('--season-ink', ink);
      if (season === 'newYear') confetti();
    }
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    clearTimeout(timer);
    timer = setTimeout(update, midnight - now + 100);
  }
  update();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
})();
