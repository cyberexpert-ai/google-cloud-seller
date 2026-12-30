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
})();
