'use strict';
// Admin additions, release 2.3: Back and Next on every page, Cancel on every pop-up form, Esc and outside-click to close pop-ups.
(function () {
  const q = (s, r) => (r || document).querySelector(s);
  const flat = () => MENU.flatMap(([, items]) => items.map(([k, t]) => [k, t]));
  const cur = () => (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/')[0];

  function pageNav() {
    const view = q('#view'); if (!view || view.dataset.nav23) return; view.dataset.nav23 = '1';
    const list = flat(); const key = cur(); const i = list.findIndex(([k]) => k === key);
    const prev = i > 0 ? list[i - 1] : null; const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
    const bar = document.createElement('div'); bar.className = 'pager23';
    bar.innerHTML = `<button type="button" class="sec" id="pg-back">&larr; Back</button><span>${i >= 0 ? `${i + 1} / ${list.length}` : ''}</span><button type="button" class="sec" id="pg-next" ${next ? '' : 'disabled'}>${next ? `Next: ${next[1]} &rarr;` : 'Next'}</button>`;
    view.appendChild(bar);
    q('#pg-back', bar).onclick = () => { if (history.length > 1 && document.referrer !== '' && key !== 'dashboard') history.back(); else location.hash = prev ? `#/${prev[0]}` : '#/dashboard'; };
    if (next) q('#pg-next', bar).onclick = () => { location.hash = `#/${next[0]}`; };
    const top = q('.top'); if (top && !q('.top-back', top) && key !== 'dashboard') {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sec top-back'; b.textContent = 'Back'; b.setAttribute('aria-label', 'Go back');
      b.onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/dashboard'; };
      const t = q('.top-title', top); top.insertBefore(b, t || null);
    }
  }

  function isModal(el) {
    if (!(el instanceof HTMLElement) || el.parentNode !== document.body) return false;
    const s = el.getAttribute('style') || '';
    return /position:\s*fixed/.test(s) && /inset:\s*0/.test(s) && !/z-index:\s*90/.test(s) && !!q('.card, div', el);
  }
  function patchModal(el) {
    if (el.dataset.m23) return; el.dataset.m23 = '1';
    const card = q('.card', el) || el.firstElementChild; if (!card) return;
    const has = Array.from(card.querySelectorAll('button,a')).some((b) => /^(cancel|close|back)$/i.test(b.textContent.trim()));
    if (!has) {
      const row = document.createElement('div'); row.className = 'row'; row.style.cssText = 'margin-top:12px;gap:8px';
      const c = document.createElement('button'); c.type = 'button'; c.className = 'sec'; c.textContent = 'Cancel'; c.onclick = () => el.remove(); row.appendChild(c); card.appendChild(row);
    }
    el.addEventListener('mousedown', (e) => { if (e.target === el) el.remove(); });
  }
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const m = Array.from(document.body.children).filter(isModal).pop(); if (m) m.remove(); });

  new MutationObserver((muts) => {
    pageNav();
    muts.forEach((m) => m.addedNodes.forEach((n) => { if (isModal(n)) patchModal(n); }));
  }).observe(document.documentElement, { childList: true, subtree: true });
  // Alt + Left / Right: previous / next admin page
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key) || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    const list = flat(); const i = list.findIndex(([k]) => k === cur()); const t = list[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (t) { e.preventDefault(); location.hash = `#/${t[0]}`; }
  });
  window.addEventListener('hashchange', () => setTimeout(pageNav, 60));
})();
