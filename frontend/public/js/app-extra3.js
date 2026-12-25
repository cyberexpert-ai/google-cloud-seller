'use strict';
// Release 1.6 (loaded after app-extra2.js): gift card store page for withdrawals. Pictures come from gift-card-images/<folder>/<FOLDER>-<value>.<ext>.
(function () {
  const EXTS = ['png', 'jpg', 'jpeg', 'webp', 'svg'];
  const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const fallbackSvg = (brand, value) => {
    const b = String(brand).replace(/[<>&"']/g, ''); const v = '\u20B9' + Number(value).toLocaleString('en-IN');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#047857"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs><rect width="320" height="200" rx="18" fill="url(#g)"/><circle cx="270" cy="30" r="70" fill="#fff" opacity=".08"/><text x="22" y="52" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#fff">${b}</text><text x="22" y="170" font-family="Arial,sans-serif" font-size="40" font-weight="800" fill="#fff">${v}</text><text x="298" y="176" text-anchor="end" font-family="Arial,sans-serif" font-size="13" fill="#d1fae5">GIFT CARD</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  };
  // Try the other file types, then draw a plain card, when a picture is missing.
  document.addEventListener('error', (e) => {
    const t = e.target; if (!t || !t.classList || !t.classList.contains('gs-img') || t.classList.contains('gs-fallback')) return;
    const tried = Number(t.dataset.t || 0) + 1; t.dataset.t = tried;
    const base = t.dataset.base;
    const order = EXTS.filter((x) => x !== t.dataset.first);
    if (base && tried <= order.length) { t.dataset.ext = order[tried - 1]; t.src = `${base}.${order[tried - 1]}`; return; }
    t.onerror = null; t.src = fallbackSvg(t.dataset.brand, t.dataset.value); t.classList.add('gs-fallback');
  }, true);
  const img = (p, cls = '') => {
    const m = String(p.image_url || '').match(/^(.*)\.([a-z]+)$/i); const base = m ? m[1] : ''; const ext = m ? m[2].toLowerCase() : '';
    return `<img class="gs-img ${cls}" loading="lazy" alt="${esc(p.brand)} gift card ${money(p.value)}" src="${esc(p.image_url || fallbackSvg(p.brand, p.value))}" data-base="${esc(base)}" data-first="${esc(ext)}" data-brand="${esc(p.brand)}" data-value="${p.value}">`;
  };
  const GW_STATUS = { pending: 'Pending', processing: 'Processing', completed: 'Completed', rejected: 'Rejected', refunded: 'Refunded' };
  const feeOf = (o, value) => r2(o.fee_flat + (value * o.fee_percent) / 100);
  const maxQty = (o, p) => { let q = 0; while (q < p.max_per_order && r2(p.value * (q + 1) + feeOf(o, p.value * (q + 1))) <= o.balance) q += 1; return q; };

  P.giftwd = async () => {
    const [o, list] = await Promise.all([api('/giftwd/options'), api('/giftwd')]);
    P.giftwd._o = o; P.giftwd._list = list;
    const feeTxt = `${o.fee_flat ? money(o.fee_flat) : ''}${o.fee_flat && o.fee_percent ? ' + ' : ''}${o.fee_percent ? `${o.fee_percent}%` : ''}` || 'none';
    const brands = [...new Set(o.products.map((p) => p.brand))];
    const head = `<h1>Gift Card Withdrawal</h1><div class="hero-card gs-hero"><div><small>Available balance</small><div class="big">${money(o.balance)}</div><small>Cards from ${money(o.min)} to ${money(o.max)} · Processing fee ${esc(feeTxt)} · ${o.mode === 'automatic' ? 'Delivered automatically' : 'Reviewed by our team'}</small></div></div>`;
    const store = !o.enabled ? '<div class="card"><h2>Gift card withdrawal</h2><p>Gift card withdrawal is not available right now.</p></div>'
      : !o.products.length ? `<div class="card"><h2>Gift card withdrawal</h2><p>No gift cards are available between ${money(o.min)} and ${money(o.max)} at the moment. Please check again later.</p></div>`
      : `<h2>Choose a brand</h2><div class="gs-brands" id="gsb">${brands.map((b) => { const first = o.products.find((p) => p.brand === b); return `<button type="button" class="gs-brand" data-b="${esc(b)}">${img(first, 'gs-bimg')}<span>${esc(b)}</span></button>`; }).join('')}</div>
        <div id="gsv" class="gs-values"></div><div id="gsc"></div>`;
    const hist = tbl(['Order ID', 'Gift card', 'Qty', 'Value', 'Fee', 'Status', 'Date', 'Details'], list.map((w) => `<tr><td><span class="mono">${esc(w.code)}</span></td><td>${esc(w.card_name)}</td><td>${w.quantity}</td><td>${money(w.value)}</td><td>${money(w.fee)}</td><td>${badge(w.status)}${w.rejection_reason ? `<br><small>${esc(w.rejection_reason)}</small>` : ''}</td><td>${date(w.created_at)}</td><td>${w.items ? `<button class="sec gwv" data-c="${esc(w.code)}">View code</button>` : '-'}</td></tr>`));
    return `${head}${store}<h2>My gift card orders</h2>${hist}`;
  };
  P.giftwd.bind = () => {
    const o = P.giftwd._o; const list = P.giftwd._list;
    document.querySelectorAll('.gwv').forEach((b) => { b.onclick = () => {
      const w = list.find((x) => x.code === b.dataset.c); if (!w || !w.items) return;
      $('#root').insertAdjacentHTML('beforeend', `<div class="modal" id="gwm"><div class="card"><h2>${esc(w.card_name)}</h2><p><small>Only you can see this. Do not share it with anyone.</small></p>${w.items.map((i) => `<div class="kv"><span>Code</span><b class="mono">${esc(i.code)}</b> <button type="button" class="sec gcp" data-v="${esc(i.code)}">Copy</button></div>${i.pin ? `<div class="kv"><span>PIN</span><b class="mono">${esc(i.pin)}</b> <button type="button" class="sec gcp" data-v="${esc(i.pin)}">Copy</button></div>` : ''}`).join('')}<button class="sec" id="gwc">Close</button></div></div>`);
      $('#gwc').onclick = () => $('#gwm').remove();
      document.querySelectorAll('.gcp').forEach((c) => { c.onclick = async () => { try { await navigator.clipboard.writeText(c.dataset.v); c.textContent = 'Copied'; } catch { c.textContent = 'Copy failed'; } }; });
    }; });
    if (!o.enabled || !o.products.length) return;
    const idem = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`; let sel = null; let qty = 1;
    const showBrand = (brand) => {
      document.querySelectorAll('.gs-brand').forEach((x) => x.classList.toggle('on', x.dataset.b === brand));
      const ps = o.products.filter((p) => p.brand === brand).sort((a, b) => a.value - b.value);
      $('#gsv').innerHTML = `<h2>${esc(brand)} gift cards</h2><div class="gs-cards">${ps.map((p) => { const can = maxQty(o, p) > 0; return `<button type="button" class="gs-card ${can ? '' : 'off'}" data-id="${esc(p.id)}" ${can ? '' : 'title="Your balance does not cover this card"'}>${img(p)}<b>${money(p.value)}</b>${can ? '' : '<small>Not enough balance</small>'}</button>`; }).join('')}</div>`;
      $('#gsc').innerHTML = ''; sel = null;
      document.querySelectorAll('.gs-card').forEach((c) => { c.onclick = () => { if (c.classList.contains('off')) return; choose(ps.find((p) => p.id === c.dataset.id)); document.querySelectorAll('.gs-card').forEach((x) => x.classList.toggle('on', x === c)); }; });
    };
    const choose = (p) => { sel = p; qty = 1; draw(); $('#gsc').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    const draw = () => {
      const p = sel; const mx = maxQty(o, p); qty = Math.min(Math.max(1, qty), Math.max(1, mx));
      const value = r2(p.value * qty); const fee = feeOf(o, value); const total = r2(value + fee);
      const bad = value < o.min ? `Minimum is ${money(o.min)}` : value > o.max ? `Maximum is ${money(o.max)}` : total > o.balance ? 'Insufficient available balance' : '';
      $('#gsc').innerHTML = `<div class="card gs-checkout"><div class="gs-prev">${img(p)}</div><div class="gs-info"><h2>${esc(p.brand)} ${money(p.value)}</h2>
        <div class="gs-qty"><span>Quantity</span><button type="button" class="sec" id="gqm" ${qty <= 1 ? 'disabled' : ''}>-</button><b id="gqv">${qty}</b><button type="button" class="sec" id="gqp" ${qty >= mx ? 'disabled' : ''}>+</button><small>You can buy up to ${mx} with your balance</small></div>
        <div class="kv"><span>Gift card value</span><span>${money(value)}</span></div><div class="kv"><span>Processing fee</span><span>${money(fee)}</span></div><div class="kv"><b>Deducted from your balance</b><b>${money(total)}</b></div>
        ${bad ? `<p class="err">${esc(bad)}</p>` : ''}<div id="err" class="err"></div><button id="gwgo" ${bad ? 'disabled' : ''}>Confirm withdrawal</button></div></div>`;
      $('#gqm').onclick = () => { qty -= 1; draw(); }; $('#gqp').onclick = () => { qty += 1; draw(); };
      $('#gwgo').onclick = async (e) => {
        e.target.disabled = true; $('#err').textContent = '';
        try { await api('/giftwd', { method: 'POST', idem, body: { productId: p.id, quantity: qty } }); if (window.flash) window.flash('success', 'Request submitted'); route(); }
        catch (x) { e.target.disabled = false; if (window.flash) window.flash('error', 'Not submitted'); $('#err').textContent = x.message; }
      };
    };
    document.querySelectorAll('.gs-brand').forEach((b) => { b.onclick = () => showBrand(b.dataset.b); });
    const first = document.querySelector('.gs-brand'); if (first) showBrand(first.dataset.b);
  };
})();
