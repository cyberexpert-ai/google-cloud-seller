'use strict';
// Landing page scroll effects: timeline progress (the reveal animation itself lives in landing.js).
(function () {
    var jr = document.getElementById('jr'); var items = jr ? jr.querySelectorAll('.jr-it') : [];
  function tl() {
    if (!jr) return; var r = jr.getBoundingClientRect(); var vh = window.innerHeight;
    var p = Math.max(0, Math.min(1, (vh * 0.6 - r.top) / r.height)); jr.style.setProperty('--jr', (p * 100).toFixed(1) + '%');
    items.forEach(function (it) { var b = it.getBoundingClientRect(); it.classList.toggle('on', b.top < vh * 0.6); });
  }
  var tick = false; window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(function () { tick = false; tl(); }); } }, { passive: true }); window.addEventListener('resize', tl); tl();
})();

// 1.9: load the remaining explore sections while the visitor scrolls.
(() => {
  const s = document.getElementById('xmore'); if (!s || !('IntersectionObserver' in window)) return;
  let busy = false; let next = 1;
  const io = new IntersectionObserver(async (es) => {
    if (!es[0].isIntersecting || busy || !next) return; busy = true;
    try {
      const r = await fetch('/api/public/landing-blocks?page=' + next); const j = await r.json();
      const t = document.createElement('div'); t.innerHTML = j.html;
      const reveal = new IntersectionObserver((en) => en.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } }), { threshold: .05 });
      [...t.children].forEach((c) => { s.parentNode.insertBefore(c, s); reveal.observe(c); });
      next = j.next; if (!next) { io.disconnect(); s.remove(); }
    } catch { /* try again on the next scroll */ }
    busy = false;
  }, { rootMargin: '800px' });
  io.observe(s);
})();
