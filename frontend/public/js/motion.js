'use strict';
// Shared motion: scroll progress bar, reveal on scroll, button ripple. Safe to load on every page.
(function () {
  if (window.__motion) return; window.__motion = true;
  var bar = document.createElement('div'); bar.id = 'sprog'; document.documentElement.appendChild(bar);
  var tick = false;
  function prog() { tick = false; var h = document.documentElement; var m = h.scrollHeight - h.clientHeight; bar.style.width = (m > 0 ? Math.min(100, (h.scrollTop / m) * 100) : 0) + '%'; }
  window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(prog); } }, { passive: true });
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('m-show'); io.unobserve(e.target); } }); }, { threshold: 0.08 });
    var watch = function () { document.querySelectorAll('.lg-card:not(.m-in),.seo-card:not(.m-in),.ex-sec:not(.m-in),.card:not(.m-in),.gs-card:not(.m-in)').forEach(function (el, i) { if (el.closest('.reveal')) return; el.classList.add('m-in'); el.style.transitionDelay = Math.min(i % 8, 7) * 40 + 'ms'; io.observe(el); }); };
    watch(); new MutationObserver(function () { watch(); }).observe(document.body, { childList: true, subtree: true });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.btn,.lg-btn,button'); if (!b || reduce || b.disabled) return;
    var r = b.getBoundingClientRect(); var s = Math.max(r.width, r.height); var d = document.createElement('span'); d.className = 'm-ripple';
    d.style.cssText = 'width:' + s + 'px;height:' + s + 'px;left:' + (e.clientX - r.left - s / 2) + 'px;top:' + (e.clientY - r.top - s / 2) + 'px'; b.appendChild(d); setTimeout(function () { d.remove(); }, 650);
  });
})();
