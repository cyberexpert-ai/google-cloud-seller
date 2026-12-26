'use strict';
// Release 1.8 (loaded after app-extra3.js): brand store with ONE photo per brand, variants + Custom amount,
// rejection screenshot links, and the optional "Connect WhatsApp" card (only when the server says WhatsApp is configured).
(function () {
  const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const feeOf = (o, v) => r2(o.fee_flat + (v * o.fee_percent) / 100);
  const fallbackSvg = (name) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#047857"/><stop offset="1" stop-color="#0ea5a4"/></linearGradient></defs><rect width="1200" height="400" fill="url(#g)"/><text x="600" y="220" font-family="Arial,sans-serif" font-size="90" font-weight="700" fill="#fff" text-anchor="middle">${String(name).replace(/[<>&"']/g, '').slice(0, 24)}</text></svg>`);
  document.addEventListener('error', (e) => { const t = e.target; if (t && t.classList && t.classList.contains('gs-bn') && !t.dataset.fb) { t.dataset.fb = 1; t.src = fallbackSvg(t.dataset.name); } }, true);
  const banner = (b, cls = '') => `<img class="gs-bn ${cls}" width="1200" height="400" loading="lazy" alt="${esc(b.name)} gift card" src="${esc(b.image_url || fallbackSvg(b.name))}" data-name="${esc(b.name)}">`;
  const GW_STATUS_FIX = (w) => (w.proof_url ? `<br><a href="${esc(w.proof_url)}" target="_blank" rel="noopener">View admin screenshot</a>` : '');

  P.giftwd = async () => {
    const [o, list] = await Promise.all([api('/giftwd/options'), api('/giftwd')]);
    P.giftwd._o = o; P.giftwd._list = list;
    const feeTxt = `${o.fee_flat ? money(o.fee_flat) : ''}${o.fee_flat && o.fee_percent ? ' + ' : ''}${o.fee_percent ? `${o.fee_percent}%` : ''}` || 'none';
    const head = `<h1>Gift Card Withdrawal</h1><div class="hero-card gs-hero"><div><small>Available balance</small><div class="big">${money(o.balance)}</div><small>Cards from ${money(o.min)} to ${money(o.max)} · Processing fee ${esc(feeTxt)}</small></div></div>`;
    const store = !o.enabled ? '<div class="card"><h2>Gift card withdrawal</h2><p>Gift card withdrawal is not available right now.</p></div>'
      : !o.brands.length ? `<div class="card"><h2>Gift card withdrawal</h2><p>No gift cards are available between ${money(o.min)} and ${money(o.max)} at the moment. Please check again later.</p></div>`
      : `<div class="gs-tools"><input id="gsq" type="search" placeholder="Search ${o.brands.length} brands" aria-label="Search brands"><select id="gsk" aria-label="Category"><option value="">All categories</option>${o.categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
        <div class="gs-brands2" id="gsb"></div><div class="gs-more"><button type="button" class="sec" id="gsmore">Show more brands</button></div><div id="gsv" class="gs-values"></div><div id="gsc"></div>`;
    const hist = tbl(['Order ID', 'Gift card', 'Qty', 'Value', 'Fee', 'Status', 'Date', 'Details'], list.map((w) => `<tr><td><span class="mono">${esc(w.code)}</span></td><td>${esc(w.card_name)}</td><td>${w.quantity}</td><td>${money(w.value)}</td><td>${money(w.fee)}</td><td>${badge(w.status)}${w.rejection_reason ? `<br><small>${esc(w.rejection_reason)}</small>` : ''}${GW_STATUS_FIX(w)}</td><td>${date(w.created_at)}</td><td>${w.items ? `<button class="sec gwv" data-c="${esc(w.code)}">View code</button>` : '-'}</td></tr>`));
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
    if (!o.enabled || !o.brands.length) return;
    const idem = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
    let shown = 24; let cur = null; let sel = null; let qty = 1; let amount = 0;
    const filtered = () => { const q = $('#gsq').value.trim().toLowerCase(); const k = $('#gsk').value; return o.brands.filter((b) => (!q || b.name.toLowerCase().includes(q)) && (!k || b.category === k)); };
    const drawBrands = () => {
      const f = filtered();
      $('#gsb').innerHTML = f.slice(0, shown).map((b) => `<button type="button" class="gs-brand2 ${cur && cur.key === b.key ? 'on' : ''}" data-k="${esc(b.key)}">${banner(b)}<span>${esc(b.name)}</span></button>`).join('') || '<p>No brand matches your search.</p>';
      $('#gsmore').style.display = f.length > shown ? '' : 'none';
      document.querySelectorAll('.gs-brand2').forEach((x) => { x.onclick = () => showBrand(o.brands.find((b) => b.key === x.dataset.k)); });
    };
    const maxQty = (unit, mxq) => { let q = 0; while (q < mxq && r2(unit * (q + 1) + feeOf(o, unit * (q + 1))) <= o.balance) q += 1; return q; };
    const showBrand = (b) => {
      cur = b; sel = null; $('#gsc').innerHTML = '';
      document.querySelectorAll('.gs-brand2').forEach((x) => x.classList.toggle('on', x.dataset.k === b.key));
      const vs = b.variants.map((v) => { const can = maxQty(v.value, v.max_per_order) > 0; return `<button type="button" class="gs-var ${can ? '' : 'off'}" data-id="${esc(v.id)}" ${can ? '' : 'title="Your balance does not cover this value"'}>${money(v.value)}</button>`; });
      if (b.custom) vs.push(`<button type="button" class="gs-var gs-cus" data-id="${esc(b.custom.id)}">Custom<small>${money(b.custom.min)} - ${money(b.custom.max)}</small></button>`);
      $('#gsv').innerHTML = `<div class="gs-selected">${banner(b, 'gs-big')}<div><h2>${esc(b.name)}</h2>${b.description ? `<p>${esc(b.description)}</p>` : ''}<p><small>Choose a value:</small></p><div class="gs-vars">${vs.join('')}</div></div></div>`;
      document.querySelectorAll('.gs-var').forEach((c) => { c.onclick = () => {
        if (c.classList.contains('off')) return;
        document.querySelectorAll('.gs-var').forEach((x) => x.classList.toggle('on', x === c));
        if (b.custom && c.dataset.id === b.custom.id) { sel = { id: b.custom.id, custom: true, min: b.custom.min, max: b.custom.max, max_per_order: 1 }; amount = Math.min(Math.max(b.custom.min, 1000), b.custom.max); }
        else { const v = b.variants.find((x) => x.id === c.dataset.id); sel = { ...v, custom: false }; amount = v.value; }
        qty = 1; draw(); $('#gsc').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }; });
    };
    const draw = () => {
      const p = sel; const unit = p.custom ? amount : p.value; const mx = p.custom ? 1 : maxQty(unit, p.max_per_order);
      qty = p.custom ? 1 : Math.min(Math.max(1, qty), Math.max(1, mx));
      const value = r2(unit * qty); const fee = feeOf(o, value); const total = r2(value + fee);
      const badAmt = p.custom && (!Number.isInteger(unit) || unit < p.min || unit > p.max) ? `Enter a whole amount between ${money(p.min)} and ${money(p.max)}` : '';
      const bad = badAmt || (value < o.min ? `Minimum is ${money(o.min)}` : value > o.max ? `Maximum is ${money(o.max)}` : total > o.balance ? 'Insufficient available balance' : '');
      $('#gsc').innerHTML = `<div class="card gs-checkout2"><h2>${esc(cur.name)} ${money(unit)}${p.custom ? ' (custom)' : ''}</h2>
        ${p.custom ? `<label class="gs-amt">Amount (₹)<input id="gam" type="number" inputmode="numeric" min="${p.min}" max="${p.max}" step="1" value="${unit}"></label><small>Between ${money(p.min)} and ${money(p.max)}</small>`
          : `<div class="gs-qty"><span>Quantity</span><button type="button" class="sec" id="gqm" ${qty <= 1 ? 'disabled' : ''}>-</button><b id="gqv">${qty}</b><button type="button" class="sec" id="gqp" ${qty >= mx ? 'disabled' : ''}>+</button><small>You can buy up to ${mx}</small></div>`}
        <div class="kv"><span>Gift card value</span><span>${money(value)}</span></div><div class="kv"><span>Processing fee</span><span>${money(fee)}</span></div><div class="kv"><b>Deducted from your balance</b><b>${money(total)}</b></div>
        ${bad ? `<p class="err">${esc(bad)}</p>` : ''}<div id="err" class="err"></div><button id="gwgo" ${bad ? 'disabled' : ''}>Confirm withdrawal</button></div>`;
      if (p.custom) { $('#gam').onchange = () => { amount = Math.round(Number($('#gam').value) || 0); draw(); }; $('#gam').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#gam').blur(); } }; }
      else { $('#gqm').onclick = () => { qty -= 1; draw(); }; $('#gqp').onclick = () => { qty += 1; draw(); }; }
      $('#gwgo').onclick = async (e) => {
        e.target.disabled = true; $('#err').textContent = '';
        try { await api('/giftwd', { method: 'POST', idem, body: { productId: p.id, quantity: qty, ...(p.custom ? { amount: unit } : {}) } }); if (window.flash) window.flash('success', 'Request submitted'); route(); }
        catch (x) { e.target.disabled = false; if (window.flash) window.flash('error', 'Not submitted'); $('#err').textContent = x.message; }
      };
    };
    $('#gsq').oninput = () => { shown = 24; drawBrands(); }; $('#gsk').onchange = () => { shown = 24; drawBrands(); };
    $('#gsmore').onclick = () => { shown += 24; drawBrands(); };
    drawBrands();
  };

  // ---- Connect WhatsApp card on the profile page (hidden unless configured) ----
  const profile = P.profile; const profileBind = P.profile && P.profile.bind;
  if (profile) {
    P.profile = async (...a) => {
      let wa = null; try { wa = await api('/whatsapp'); } catch { wa = null; }
      P.profile._wa = wa;
      const html = await profile(...a);
      if (!wa) return html;
      return `${html}<div class="card" id="wacard"><h2>WhatsApp</h2>${wa.linked ? `<p>Connected: <b>${esc(wa.masked)}</b></p><button class="sec" id="wun">Disconnect</button>` : '<p>Use your account from WhatsApp: check balance, see listings, create a listing.</p><button id="wgo">Connect WhatsApp</button>'}<div id="wmsg"></div></div>`;
    };
    P.profile.bind = (...a) => {
      if (profileBind) profileBind(...a);
      if ($('#wgo')) $('#wgo').onclick = async () => { try { const r = await api('/whatsapp/link-code', { method: 'POST' }); $('#wmsg').innerHTML = `<p>Send this code to our WhatsApp number within ${r.minutes} minutes:</p><p class="big mono">${esc(r.code)}</p>${r.link ? `<a class="btn" target="_blank" rel="noopener" href="${esc(r.link)}">Open WhatsApp</a>` : ''}`; } catch (e) { $('#wmsg').textContent = e.message; } };
      if ($('#wun')) $('#wun').onclick = async () => { await api('/whatsapp', { method: 'DELETE' }); route(); };
    };
  }
})();
