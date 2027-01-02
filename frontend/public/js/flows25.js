'use strict';
// 2.5: gift card pages become real steps with their own address: choose brand -> choose value -> confirm. Back button and browser Back work on every step.
(function () {
  if (typeof P === 'undefined') return;
  const hide = (el) => { if (el) el.style.display = 'none'; };
  const stepBar = (n, total, labels, backHref) => `<div class="z25-steps" aria-label="Progress">${labels.map((l, i) => `<span class="${i + 1 === n ? 'on' : i + 1 < n ? 'done' : ''}"><i>${i + 1}</i>${l}</span>`).join('')}</div>${backHref ? `<p><a class="sec z25-back" href="${backHref}">Back</a></p>` : ''}`;
  const putTop = (html) => { const v = document.getElementById('view'); if (v) { const h1 = v.querySelector('h1'); (h1 || v.firstChild) && (h1 ? h1.insertAdjacentHTML('afterend', html) : v.insertAdjacentHTML('afterbegin', html)); } };
  const hideAfter = (el) => { for (let n = el && el.nextElementSibling; n; n = n.nextElementSibling) hide(n); };

  // One listener for the whole session: a real click on a brand or value only changes the address (the route then draws that step).
  document.addEventListener('click', (e) => {
    if (window.__z25 || !/^#\/giftwd/.test(location.hash) || !document.getElementById('gsb')) return;
    const cur = new URLSearchParams(location.hash.split('?')[1] || '');
    const br = e.target.closest && e.target.closest('.gs-brand2'); const vr = e.target.closest && e.target.closest('.gs-var');
    if (br) { e.stopImmediatePropagation(); e.preventDefault(); location.hash = `#/giftwd?b=${encodeURIComponent(br.dataset.k)}`; }
    else if (vr && !vr.classList.contains('off')) { e.stopImmediatePropagation(); e.preventDefault(); location.hash = `#/giftwd?b=${encodeURIComponent(cur.get('b') || '')}&v=${encodeURIComponent(vr.dataset.id)}`; }
  }, true);

  // ---- gift card withdrawal ----
  const gw = P.giftwd; const gwBind = gw && gw.bind;
  if (gw && gwBind) {
    const wrapped = async (a, q) => gw(a, q);
    wrapped.bind = (a, q) => {
      gwBind(a, q);
      const b = q && q.get('b'); const v = q && q.get('v');
      const click = (el) => { window.__z25 = true; try { el.click(); } finally { window.__z25 = false; } };
      const gsc = document.getElementById('gsc'); const gsv = document.getElementById('gsv');
      if (!b) { putTop(stepBar(1, 3, ['Choose brand', 'Choose value', 'Confirm'])); return; }
      const q0 = document.getElementById('gsq'); const k0 = document.getElementById('gsk');
      if (q0) { const o = gw._o; const br = o && o.brands.find((x) => x.key === b); if (br) { q0.value = br.name; q0.dispatchEvent(new Event('input')); } }
      const btn = Array.from(document.querySelectorAll('.gs-brand2')).find((x) => x.dataset.k === b);
      if (!btn) { location.hash = '#/giftwd'; return; }
      click(btn);
      hide(document.querySelector('.gs-tools')); hide(document.getElementById('gsb')); hide(document.querySelector('.gs-more')); hide(k0);
      hideAfter(gsc);
      if (!v) { putTop(stepBar(2, 3, ['Choose brand', 'Choose value', 'Confirm'], '#/giftwd')); return; }
      const vb = Array.from(document.querySelectorAll('.gs-var')).find((x) => x.dataset.id === v);
      if (!vb || vb.classList.contains('off')) { location.hash = `#/giftwd?b=${encodeURIComponent(b)}`; return; }
      click(vb); hide(gsv);
      putTop(stepBar(3, 3, ['Choose brand', 'Choose value', 'Confirm'], `#/giftwd?b=${encodeURIComponent(b)}`));
      if (gsc) gsc.scrollIntoView({ block: 'nearest' });
    };
    wrapped._o = gw._o; P.giftwd = wrapped;
    Object.defineProperty(wrapped, '_o', { get() { return gw._o; }, set(x) { gw._o = x; } });
    Object.defineProperty(wrapped, '_list', { get() { return gw._list; }, set(x) { gw._list = x; } });
  }

  // ---- gift card purchase from wallet ----
  const gc = P.giftcards; const gcBind = gc && gc.bind;
  if (gc && gcBind) {
    const wrapped = async (a, q) => gc(a, q);
    wrapped.bind = (a, q) => {
      gcBind(a, q);
      const id = q && q.get('c');
      const cards = Array.from(document.querySelectorAll('.gc > .card'));
      if (!id) {
        cards.forEach((c) => {
          const cid = (c.querySelector('.gbuy') || c.querySelector('.gq') || {}).dataset; if (!cid) return;
          ['label', '.gq', '.gsum', '.gbuy'].forEach((s) => c.querySelectorAll(s).forEach(hide));
          c.insertAdjacentHTML('beforeend', `<a class="btn" href="#/giftcards?c=${encodeURIComponent(cid.id)}">Select</a>`);
        });
        putTop(stepBar(1, 2, ['Choose card', 'Quantity and confirm']));
        return;
      }
      cards.forEach((c) => { const m = c.querySelector('.gq'); if (!m || m.dataset.id !== id) hide(c); });
      const has = cards.some((c) => { const m = c.querySelector('.gq'); return m && m.dataset.id === id; });
      if (!has) { location.hash = '#/giftcards'; return; }
      const v = document.getElementById('view'); const hdr = v && v.querySelectorAll('h2'); if (hdr) hdr.forEach((h) => { if (/My gift card orders/i.test(h.textContent)) { hide(h); hideAfter(h); } });
      putTop(stepBar(2, 2, ['Choose card', 'Quantity and confirm'], '#/giftcards'));
    };
    P.giftcards = wrapped;
  }
})();
