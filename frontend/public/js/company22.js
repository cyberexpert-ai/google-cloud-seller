/* Release 2.2: animated counters, scroll reveal fallback, team search. No external dependencies. */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function count(el) {
    var end = parseFloat(el.getAttribute('data-count')) || 0; var suf = el.getAttribute('data-suffix') || '';
    if (reduce) { el.textContent = end.toLocaleString('en-IN') + suf; return; }
    var t0 = null; var dur = 1100;
    function step(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / dur); var e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(end * e).toLocaleString('en-IN') + suf; if (p < 1) requestAnimationFrame(step); }
    requestAnimationFrame(step);
  }
  var nodes = [].slice.call(document.querySelectorAll('[data-count]'));
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); count(e.target); } }); }, { threshold: 0.4 });
    nodes.forEach(function (n) { io.observe(n); });
  } else nodes.forEach(count);
  // .s-rise elements (server-rendered pages) fade in on scroll; they are visible without JavaScript.
  var rise = [].slice.call(document.querySelectorAll('.s-rise'));
  if (!reduce && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-rise');
    var io2 = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io2.unobserve(e.target); } }); }, { threshold: 0.08 });
    rise.forEach(function (n) { io2.observe(n); });
  }

  // 2.3: back-to-top button, reading progress on articles, copy-link buttons.
  var up = document.createElement('button'); up.type = 'button'; up.className = 'zv-top'; up.setAttribute('aria-label', 'Back to top'); up.title = 'Back to top';
  up.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  up.onclick = function () { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); };
  document.body.appendChild(up);
  var art = document.querySelector('.s-post-full'); var bar = null;
  if (art) { bar = document.createElement('div'); bar.className = 'zv-read'; document.body.appendChild(bar); }
  function onScroll() {
    up.classList.toggle('on', window.scrollY > 500);
    if (bar && art) { var r = art.getBoundingClientRect(); var t = Math.min(1, Math.max(0, (-r.top) / Math.max(1, r.height - window.innerHeight))); bar.style.transform = 'scaleX(' + t + ')'; }
  }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  [].forEach.call(document.querySelectorAll('.s-post-full header, .s-prof-txt'), function (host) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'zv-copy'; b.textContent = 'Copy link';
    b.onclick = function () {
      var url = (document.querySelector('link[rel=canonical]') || {}).href || location.href;
      var done = function () { b.textContent = 'Link copied'; setTimeout(function () { b.textContent = 'Copy link'; }, 1800); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link', url); }); else window.prompt('Copy this link', url);
    };
    host.appendChild(b);
  });
})();
