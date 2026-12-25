'use strict';
// Filters the policy cards on /legal as you type.
(function () {
  var q = document.getElementById('lgq'); var g = document.getElementById('lggrid'); if (!q || !g) return;
  q.addEventListener('input', function () {
    var t = q.value.trim().toLowerCase();
    Array.prototype.forEach.call(g.children, function (c) { c.style.display = !t || c.textContent.toLowerCase().indexOf(t) > -1 ? '' : 'none'; });
  });
})();
