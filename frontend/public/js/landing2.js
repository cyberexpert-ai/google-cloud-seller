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
