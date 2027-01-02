'use strict';
// Founder executive profile: 3D tilt, flip cards, catalog search/filter, scroll-spy, print, count-up. Works without JS (content is server-rendered).
(function () {
  const root = document.getElementById('ex25'); if (!root) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tilt = root.querySelector('.ex25-tilt'); const hero = root.querySelector('.ex25-hero');
  if (tilt && hero && !reduce) {
    hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5; const y = (e.clientY - r.top) / r.height - .5; tilt.style.transform = `rotateY(${x * 10}deg) rotateX(${-y * 8}deg)`; });
    hero.addEventListener('pointerleave', () => { tilt.style.transform = ''; });
  }
  root.querySelectorAll('.ex25-flip').forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
  const print = root.querySelector('[data-ex-print]'); if (print) print.addEventListener('click', () => { root.querySelectorAll('.ex25-cat').forEach((d) => { d.open = true; }); window.print(); });
  // catalog
  const q = document.getElementById('ex-q'); const cat = document.getElementById('ex-cat'); const lvl = document.getElementById('ex-lvl'); const cnt = document.getElementById('ex-count'); const allBtn = document.getElementById('ex-all');
  const groups = Array.from(root.querySelectorAll('.ex25-cat')); const total = Number(root.dataset.total) || 0;
  function apply() {
    const term = (q.value || '').trim().toLowerCase(); let shown = 0;
    groups.forEach((g) => {
      const okCat = !cat.value || g.dataset.cat === cat.value; let n = 0;
      g.querySelectorAll('li').forEach((li) => { const ok = okCat && (!term || li.dataset.n.includes(term)) && (!lvl.value || li.dataset.l === lvl.value); li.hidden = !ok; if (ok) n++; });
      g.hidden = n === 0; shown += n; if (term || lvl.value) g.open = n > 0; const s = g.querySelector('summary small'); if (s) s.textContent = n;
    });
    cnt.textContent = `Showing ${shown} of ${total} technologies`;
  }
  if (q && cat && lvl && cnt) { [q, cat, lvl].forEach((el) => el.addEventListener('input', apply)); apply(); }
  if (allBtn) allBtn.addEventListener('click', () => { const open = allBtn.dataset.open !== '1'; groups.forEach((g) => { if (!g.hidden) g.open = open; }); allBtn.dataset.open = open ? '1' : '0'; allBtn.textContent = open ? 'Collapse all' : 'Expand all'; });
  // scroll-spy
  const links = Array.from(root.querySelectorAll('.ex25-nav a')); const secs = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
    secs.forEach((s) => io.observe(s));
  }
  // count-up (only the verified numbers)
  if (!reduce && 'IntersectionObserver' in window) root.querySelectorAll('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count); if (!end) return; const io = new IntersectionObserver((es) => { if (!es[0].isIntersecting) return; io.disconnect(); const t0 = performance.now(); const step = (t) => { const p = Math.min(1, (t - t0) / 900); el.textContent = Math.round(end * p); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }); io.observe(el);
  });
})();
