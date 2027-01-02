'use strict';
// Any picture that fails to load is replaced by a clean placeholder so no broken-image icons or empty boxes are shown.
(function () {
  document.addEventListener('error', (e) => {
    const t = e.target; if (!t || t.tagName !== 'IMG' || t.dataset.ph24) return;
    if ((t.className || '').toString().split(/\s+/).some((c) => c.indexOf('gs-') === 0)) return; // gift store has its own fallback
    t.dataset.ph24 = '1';
    const label = String(t.alt || 'ZOVO').replace(/[<>&"']/g, '').slice(0, 24) || 'ZOVO';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#047857"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs><rect width="320" height="200" rx="16" fill="url(#g)"/><text x="160" y="108" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" font-weight="700" fill="#fff">' + label + '</text></svg>';
    t.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }, true);
})();
