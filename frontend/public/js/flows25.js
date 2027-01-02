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

  // ---- referrals: copy + share to any app ----
  if (typeof api === 'function' && P.referrals) {
    P.referrals = async () => {
      const [r, h] = await Promise.all([api('/referrals'), api('/referral-history')]);
      const web = `${location.origin}/#/register?ref=${r.code}`; const bot = r.link || '';
      const msg = 'Join me on ZOVO Seller: sell your services and withdraw your earnings to Bank, UPI or Gift Card.';
      const enc = encodeURIComponent; const linkRow = (label, url) => url ? `<div class="z25-ref"><label>${label}</label><div class="z25-copy"><input readonly value="${esc(url)}" aria-label="${label}"><button type="button" class="sec" data-copy="${esc(url)}">Copy link</button></div><div class="z25-share"><a class="sec" target="_blank" rel="noopener" href="https://wa.me/?text=${enc(msg + ' ' + url)}">WhatsApp</a><a class="sec" target="_blank" rel="noopener" href="https://t.me/share/url?url=${enc(url)}&text=${enc(msg)}">Telegram</a><a class="sec" href="mailto:?subject=${enc('Join me on ZOVO Seller')}&body=${enc(msg + ' ' + url)}">Email</a><a class="sec" href="sms:?&body=${enc(msg + ' ' + url)}">SMS</a><button type="button" class="sec" data-share="${esc(url)}">More apps</button></div></div>` : '';
      return `<h1>Referrals</h1><div class="grid"><div class="card stat"><b>${r.total}</b><span>Total</span></div><div class="card stat"><b>${r.qualified}</b><span>Qualified</span></div><div class="card stat"><b>${r.pending_referrals}</b><span>Pending</span></div><div class="card stat"><b>${money(r.paid_rewards)}</b><span>Rewards paid</span></div></div><div class="card"><p>Your code: <b>${esc(r.code)}</b> <button type="button" class="sec" data-copy="${esc(r.code)}">Copy code</button></p>${linkRow('Website link', web)}${linkRow('Telegram bot link', bot)}<p class="z25-note" id="z25-copied" role="status" aria-live="polite"></p></div><h2>Referral history</h2>` + tbl(['Name', 'Joined', 'Qualified', 'Reward'], h.map((x) => `<tr><td>${esc(x.name)}</td><td>${date(x.created_at)}</td><td>${x.qualified ? 'Yes' : 'Pending'}</td><td>${x.reward ? money(x.reward) : '-'}</td></tr>`));
    };
    P.referrals.bind = () => {
      const note = document.getElementById('z25-copied'); const say = (t) => { if (note) { note.textContent = t; setTimeout(() => { note.textContent = ''; }, 2500); } };
      document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
        const v = b.dataset.copy; try { await navigator.clipboard.writeText(v); say('Copied.'); } catch { const i = document.createElement('input'); i.value = v; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); say('Copied.'); } catch { say('Press and hold the link to copy it.'); } i.remove(); }
      }));
      document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', async () => { const url = b.dataset.share; if (navigator.share) { try { await navigator.share({ title: 'ZOVO Seller', text: 'Join me on ZOVO Seller', url }); } catch { /* cancelled */ } } else { try { await navigator.clipboard.writeText(url); say('Sharing is not supported here. Link copied.'); } catch { say('Sharing is not supported here.'); } } }));
    };
  }
})();
