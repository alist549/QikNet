(() => {
  const rail = document.getElementById('rail');
  const cards = [...rail.children];
  const controls = document.querySelector('.rail-controls');
  const toggle = controls.querySelector('.rail-toggle');
  const dots = controls.querySelector('.dots');
  const mobile = matchMedia('(max-width: 759px)');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches;
  let visible = false;
  let hovering = false;
  let dragging = false;
  let stops = [];
  let timer;

  function current() {
    return stops.reduce((best, left, i) =>
      Math.abs(left - rail.scrollLeft) < Math.abs(stops[best] - rail.scrollLeft) ? i : best, 0);
  }

  function go(index) {
    rail.scrollTo({left: stops[index], behavior: motion.matches ? 'instant' : 'smooth'});
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || !visible || document.hidden || hovering || dragging ||
        rail.contains(document.activeElement) || stops.length < 2) return;
    timer = setTimeout(() => go((current() + 1) % stops.length), mobile.matches ? 4200 : 5000);
  }

  function sync() {
    const selected = current();
    [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === selected)));
    schedule();
  }

  function measure() {
    const first = cards[0].getBoundingClientRect().left;
    const end = rail.scrollWidth - rail.clientWidth;
    const positions = cards.map(card => Math.min(end, Math.round(card.getBoundingClientRect().left - first)));
    stops = positions.filter((left, i) => !i || left - positions[i - 1] > 2);
    if (dots.children.length !== stops.length) {
      dots.replaceChildren(...stops.map((_, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', 'Show ' + cards[i].querySelector('h3').innerText.replace(/\s+/g, ' ').trim());
        dot.onclick = () => go(i);
        return dot;
      }));
    }
    controls.hidden = stops.length < 2;
    sync();
  }

  function setPaused(value) {
    paused = value;
    toggle.textContent = paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' Starlink slideshow');
    schedule();
  }

  toggle.onclick = () => setPaused(!paused);
  motion.addEventListener('change', () => setPaused(motion.matches));
  rail.addEventListener('scroll', sync, {passive: true});
  rail.addEventListener('pointerenter', e => { hovering = e.pointerType === 'mouse'; schedule(); });
  rail.addEventListener('pointerleave', () => { hovering = false; schedule(); });
  rail.addEventListener('pointerdown', () => { dragging = true; schedule(); });
  for (const event of ['pointerup', 'pointercancel']) {
    window.addEventListener(event, () => { if (dragging) { dragging = false; schedule(); } });
  }
  rail.addEventListener('focusin', schedule);
  rail.addEventListener('focusout', () => requestAnimationFrame(schedule));
  document.addEventListener('visibilitychange', schedule);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
    schedule();
  }, {threshold: [0, 0.15]}).observe(rail);
  new ResizeObserver(measure).observe(rail);
  setPaused(paused);
  measure();
})();
