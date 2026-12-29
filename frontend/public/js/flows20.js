'use strict';
// Release 2.0 (loaded last): step-by-step pages for payout methods and withdrawals, a confirm/cancel layer for important buttons.
// Every step is its own page (hash route), state lives in sessionStorage only for the current tab. No secrets are stored here.
(() => {
  const F = {
    get() { try { return JSON.parse(sessionStorage.getItem('zvf') || '{}'); } catch { return {}; } },
    set(o) { try { sessionStorage.setItem('zvf', JSON.stringify({ ...F.get(), ...o })); } catch { /* private mode */ } },
    clear() { try { sessionStorage.removeItem('zvf'); } catch { /* ignore */ } },
  };
  const go = (h) => { location.hash = '#/' + h; };
  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const IC2 = {
    upi: '<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M11 18h2M9 7l3 3 3-3M9 12l3 3 3-3"/>',
    bank: '<path d="M3 10 12 4l9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>',
    gift: '<path d="M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-2 0-4-1-4-3s3-2 4 3zM12 8c2 0 4-1 4-3s-3-2-4 3z"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9v.01M18 15v.01"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.4 8.2 8 9 4.6-.8 8-4 8-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    warn: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
  };
  const ic = (n, s) => `<svg class="zf-i" viewBox="0 0 24 24" width="${s || 22}" height="${s || 22}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${IC2[n]}</svg>`;
  const steps = (list, cur) => `<ol class="zf-steps">${list.map((t, i) => `<li class="${i < cur ? 'done' : i === cur ? 'on' : ''}"><b>${i < cur ? ic('ok', 16) : i + 1}</b><span>${t}</span></li>`).join('')}</ol>`;
  const head = (t, sub) => `<div class="zf-head"><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const kv = (rows) => `<div class="zf-kv">${rows.filter(Boolean).map(([k, v, c]) => `<div class="${c || ''}"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
  const nav = (o) => `<div class="zf-actions">${o.back ? `<a class="zf-btn sec" href="#/${o.back}">Back</a>` : '<span></span>'}<a class="zf-btn ghost" href="#/${o.cancel || 'payout'}" data-zf-cancel>Cancel</a>${o.next || ''}</div>`;
  const maskTail = (s) => { s = String(s || ''); return s.length > 4 ? 'XXXX' + s.slice(-4) : s; };
  const settings = () => Promise.all([api('/payout-accounts'), api('/withdrawal-settings'), api('/wallet')]).then(([a, s, w]) => ({ a, s, w }));
  const enabledMethods = (s) => (s.methods || []).filter((m) => ['upi', 'bank'].includes(m));
  const calc = (a, s) => {
    const pc = (x, p) => r2(x * (Number(p) || 0) / 100);
    const plat = r2(Number(s.platform_fee_flat || 0) + pc(a, s.platform_fee_percent)); const rbi = r2(Number(s.rbi_fee_flat || 0) + pc(a, s.rbi_fee_percent)); const gst = pc(a, s.gst_percent);
    return { plat, rbi, gst, net: r2(a - plat - rbi - gst) };
  };

  // ---------- Confirm layer: every important button asks once more with Confirm and Cancel ----------
  const NEED = /^\s*(save|submit|send|add|create|update|apply|claim|redeem|request|withdraw|confirm|remove|delete|unlink|disconnect|revoke|close|cancel listing|pay|place|log ?out|sign ?out)\b/i;
  const SKIP = '.auth, .z21-pal, .z21-qa, .zc-panel, .zc-fab, #zv-confirm, .zf-nocheck, [data-no-confirm], #zv-flash';
  function ask(text, label) {
    return new Promise((resolve) => {
      const old = document.getElementById('zv-confirm'); if (old) old.remove();
      const m = document.createElement('div'); m.id = 'zv-confirm'; m.className = 'zv-cf'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = `<div class="zv-cf-box"><div class="zv-cf-ic">${ic('shield', 28)}</div><h3>Please confirm</h3><p></p><div class="zv-cf-row"><button type="button" class="zf-btn ghost" data-x="0">Cancel</button><button type="button" class="zf-btn" data-x="1"></button></div></div>`;
      m.querySelector('p').textContent = text; m.querySelector('[data-x="1"]').textContent = label || 'Yes, confirm';
      const end = (v) => { m.remove(); document.removeEventListener('keydown', key); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') end(false); };
      m.addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (b) end(b.dataset.x === '1'); else if (e.target === m) end(false); });
      document.addEventListener('keydown', key); document.body.append(m); m.querySelector('[data-x="1"]').focus();
    });
  }
  window.zvConfirm = ask;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button, input[type=submit], a[data-confirm]'); if (!b || !b.closest('#root')) return;
    if (b.dataset.zvOk) { delete b.dataset.zvOk; return; }
    if (window.__zvConfirmOff || b.closest(SKIP) || b.disabled) return;
    let text = b.dataset.confirm; const label = (b.textContent || b.value || '').trim();
    if (!text) { if (b.type === 'button' && b.classList.contains('sec') && !/remove|delete/i.test(label)) return; if (!NEED.test(label) && !b.classList.contains('del')) return; text = `Do you want to continue with "${label.slice(0, 60)}"?`; }
    if (b.dataset.confirm === 'off') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (await ask(text, /^(remove|delete)/i.test(label) || b.classList.contains('del') ? 'Yes, remove' : 'Yes, confirm')) { b.dataset.zvOk = '1'; b.click(); }
  }, true);

  // ---------- menu entries ----------
  try { const fin = MENU.find((g) => g[0] === 'FINANCE'); if (fin && !fin[1].some((i) => i[0] === 'withdraw')) fin[1].splice(2, 0, ['withdraw', 'Withdraw money', 'wallet']); } catch { /* ignore */ }

  // ---------- Payout hub ----------
  P.payout = async () => {
    F.clear(); const { a, s, w } = await settings(); const em = enabledMethods(s); const ok = a.filter((x) => em.includes(x.method));
    const card = (href, i, t, d, off) => `<a class="zf-card ${off ? 'off' : ''}" href="${off ? '#/payout' : '#/' + href}">${ic(i, 26)}<div><b>${t}</b><small>${d}</small></div></a>`;
    return `${head('Payout', 'Add a payout method, then withdraw your balance. Each step is a separate page.')}
    <div class="zf-hero"><div><small>Available balance</small><b>${money(w.available)}</b></div><div><small>On hold</small><b>${money(w.hold)}</b></div><div><small>Minimum / maximum</small><b>${money(s.min)} - ${money(s.max)}</b></div>${ok.length ? '<a class="zf-btn light" href="#/withdraw">Withdraw money</a>' : '<a class="zf-btn light" href="#/payout-add/' + (em[0] || 'upi') + '">Add payout method</a>'}</div>
    <h2 class="zf-h2">Add a payout method</h2><div class="zf-cards">${card('payout-add/upi', 'upi', 'Add UPI ID', 'Enter, verify, review, save', !em.includes('upi'))}${card('payout-add/bank', 'bank', 'Add bank account', 'Details, IFSC check, review, save', !em.includes('bank'))}${card('giftcards', 'gift', 'Withdraw as gift card', 'Pick a brand and amount')}</div>
    <h2 class="zf-h2">Saved payout methods</h2><div class="zf-list">${a.map((x) => `<div class="zf-row">${ic(x.method === 'upi' ? 'upi' : 'bank', 24)}<div><b>${esc(x.masked)}</b><small>${esc(x.holder_name)}${x.verified_name ? ' - verified name: ' + esc(x.verified_name) : ''}</small></div><button class="sec del" data-id="${x.id}" data-confirm="Remove ${esc(x.masked)} from your saved payout methods?">Remove</button></div>`).join('') || '<div class="zf-empty">No payout method yet. Add a UPI ID or bank account above.</div>'}</div>
    <div class="zf-note">${ic('clock', 18)}<span>Processing time: ${esc(s.processing_time || 'as shown on the preview page')}. Fees and GST are shown on the preview page before you confirm.</span></div>`;
  };
  P.payout.bind = () => document.querySelectorAll('.del').forEach((b) => { b.onclick = async () => { try { await api('/payout-accounts/' + b.dataset.id, { method: 'DELETE' }); window.flash && window.flash('success', 'Payout method removed'); route(); } catch (x) { alert(x.message); } }; });

  // ---------- Add UPI / Bank, one page per step ----------
  const ADD_UPI = ['Enter UPI ID', 'Verify', 'Review', 'Saved']; const ADD_BANK = ['Account details', 'IFSC check', 'Review', 'Saved'];
  P['payout-add'] = async (arg) => {
    const [kind, step] = String(arg || 'upi').split('/'); const st = F.get().add || {};
    const s = await api('/withdrawal-settings'); const em = enabledMethods(s);
    if (kind === 'done') {
      return `<div class="zf-wrap">${steps(st.kind === 'bank' ? ADD_BANK : ADD_UPI, 4)}<div class="zf-done">${ic('ok', 56)}<h1>Payout method saved</h1><p>${esc(st.masked || 'Your payout method')} is ready to use.</p><div class="zf-actions c"><a class="zf-btn" href="#/withdraw">Withdraw now</a><a class="zf-btn sec" href="#/payout-add/${st.kind === 'bank' ? 'upi' : 'bank'}">Add another method</a><a class="zf-btn ghost" href="#/payout">Back to Payout</a></div></div></div>`;
    }
    if (!['upi', 'bank'].includes(kind) || !em.includes(kind)) return `${head('Method not available')}<div class="zf-note warn">${ic('warn', 18)}<span>This payout method is switched off right now.</span></div><a class="zf-btn" href="#/payout">Back to Payout</a>`;
    if (kind === 'upi') {
      if (!step) return `<div class="zf-wrap">${steps(ADD_UPI, 0)}${head('Add UPI ID', 'Step 1 of 4. Enter your UPI ID and the name on that account.')}<form id="zf1" class="zf-form"><label>Account holder name</label><input id="zh" required maxlength="80" value="${esc(st.holder || '')}" autocomplete="name"><label>UPI ID</label><input id="zu" required maxlength="80" placeholder="name@bank" value="${esc(st.upi || '')}" autocapitalize="off" autocomplete="off"><div id="err" class="err"></div>${nav({ cancel: 'payout', next: '<button class="zf-btn">Continue</button>' })}</form></div>`;
      if (step === 'verify') { if (!st.upi) { go('payout-add/upi'); return ''; } return `<div class="zf-wrap">${steps(ADD_UPI, 1)}${head('Verify UPI ID', 'Step 2 of 4. We check the UPI ID format and, when available, the registered name.')}<div class="zf-card static">${ic('upi', 26)}<div><b>${esc(st.upi)}</b><small>${esc(st.holder)}</small></div></div><div id="zres" class="zf-res">Checking...</div>${nav({ back: 'payout-add/upi', cancel: 'payout', next: '<a class="zf-btn" id="zn" href="#/payout-add/upi/review" hidden>Continue</a>' })}</div>`; }
      if (step === 'review') { if (!st.upi) { go('payout-add/upi'); return ''; } return `<div class="zf-wrap">${steps(ADD_UPI, 2)}${head('Review and save', 'Step 3 of 4. Check everything, then press Save.')}${kv([['Method', 'UPI'], ['Account holder', esc(st.holder)], ['UPI ID', esc(st.upi)], st.vname ? ['Name from bank', esc(st.vname)] : null])}<div id="err" class="err"></div>${nav({ back: 'payout-add/upi/verify', cancel: 'payout', next: '<button class="zf-btn" id="zsave" data-confirm="Save this UPI ID as a payout method?">Save UPI account</button>' })}</div>`; }
    }
    if (kind === 'bank') {
      if (!step) return `<div class="zf-wrap">${steps(ADD_BANK, 0)}${head('Add bank account', 'Step 1 of 4. Enter the account details exactly as in your passbook.')}<form id="zb1" class="zf-form"><label>Account holder name</label><input id="bh" required maxlength="80" value="${esc(st.holder || '')}"><label>Bank name</label><input id="bn" required maxlength="80" value="${esc(st.bankName || '')}"><label>Account number</label><input id="ba" required inputmode="numeric" pattern="[0-9]{6,20}" maxlength="20" value="${esc(st.acc || '')}" autocomplete="off"><label>Re-enter account number</label><input id="bc" required inputmode="numeric" pattern="[0-9]{6,20}" maxlength="20" value="${esc(st.acc || '')}" autocomplete="off"><div id="err" class="err"></div>${nav({ cancel: 'payout', next: '<button class="zf-btn">Continue</button>' })}</form></div>`;
      if (step === 'ifsc') { if (!st.acc) { go('payout-add/bank'); return ''; } return `<div class="zf-wrap">${steps(ADD_BANK, 1)}${head('IFSC check', 'Step 2 of 4. Enter the branch IFSC code and check it.')}<form id="zb2" class="zf-form"><label>IFSC code</label><input id="bi" required maxlength="11" placeholder="SBIN0000001" value="${esc(st.ifsc || '')}" autocapitalize="characters" autocomplete="off"><div class="zf-actions"><button type="button" class="zf-btn sec" id="bchk" data-confirm="off">Check IFSC</button></div><div id="ires" class="zf-res"></div><div id="err" class="err"></div>${nav({ back: 'payout-add/bank', cancel: 'payout', next: '<button class="zf-btn">Continue</button>' })}</form></div>`; }
      if (step === 'review') { if (!st.ifsc) { go('payout-add/bank'); return ''; } return `<div class="zf-wrap">${steps(ADD_BANK, 2)}${head('Review and save', 'Step 3 of 4. Check everything, then press Save.')}${kv([['Method', 'Bank transfer'], ['Account holder', esc(st.holder)], ['Bank', esc(st.bankName)], ['Account number', esc(maskTail(st.acc))], ['IFSC', esc(st.ifsc)], st.branch ? ['Branch', esc(st.branch)] : null])}<div id="err" class="err"></div>${nav({ back: 'payout-add/bank/ifsc', cancel: 'payout', next: '<button class="zf-btn" id="zsave" data-confirm="Save this bank account as a payout method?">Save bank account</button>' })}</div>`; }
    }
    go('payout-add/' + kind); return '';
  };
  P['payout-add'].bind = (arg) => {
    const [kind, step] = String(arg || 'upi').split('/'); const st = F.get().add || {}; const setAdd = (o) => F.set({ add: { ...(F.get().add || {}), kind, ...o } });
    const err = (m) => { const e = document.getElementById('err'); if (e) e.textContent = m; };
    document.querySelectorAll('[data-zf-cancel]').forEach((a) => a.addEventListener('click', () => F.clear()));
    if (kind === 'upi' && !step) { const f = document.getElementById('zf1'); if (f) f.onsubmit = (e) => { e.preventDefault(); const u = val('zu').trim(); if (!/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,40}$/.test(u)) return err('That does not look like a UPI ID. Example: name@bank'); setAdd({ holder: val('zh').trim(), upi: u, vname: '' }); go('payout-add/upi/verify'); }; }
    if (kind === 'upi' && step === 'verify') {
      (async () => { const box = document.getElementById('zres'); if (!box) return; try { const r = await api('/payout/verify-upi', { method: 'POST', body: { upi: st.upi } }); const n = document.getElementById('zn');
        if (r.valid) { box.className = 'zf-res ok'; box.innerHTML = `${ic('ok', 20)}<span>${r.name ? `Valid UPI ID. Name on account: <b>${esc(r.name)}</b>` : esc(r.reason || 'UPI ID format is valid.')}</span>`; setAdd({ vname: r.name || '' }); if (n) n.hidden = false; } else { box.className = 'zf-res bad'; box.innerHTML = `${ic('warn', 20)}<span>${esc(r.reason || 'This UPI ID is not valid.')} Go back and correct it.</span>`; }
      } catch (x) { box.className = 'zf-res bad'; box.textContent = x.message; } })();
    }
    if (kind === 'bank' && !step) { const f = document.getElementById('zb1'); if (f) f.onsubmit = (e) => { e.preventDefault(); if (val('ba') !== val('bc')) return err('Account numbers do not match.'); setAdd({ holder: val('bh').trim(), bankName: val('bn').trim(), acc: val('ba').trim() }); go('payout-add/bank/ifsc'); }; }
    if (kind === 'bank' && step === 'ifsc') {
      const i = document.getElementById('bi'); const box = document.getElementById('ires'); let good = Boolean(st.branch);
      i.addEventListener('input', () => { i.value = i.value.toUpperCase().replace(/\s/g, ''); good = false; });
      document.getElementById('bchk').onclick = async () => { const c = i.value.trim(); if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(c)) { box.className = 'zf-res bad'; box.textContent = 'Invalid IFSC. It has 11 characters: 4 letters, 0, then 6 letters or digits.'; return; } box.className = 'zf-res'; box.textContent = 'Checking...';
        try { const r = await api('/ifsc/' + encodeURIComponent(c)); good = true; setAdd({ ifsc: c, branch: [r.bank, r.branch].filter(Boolean).join(', '), bankName: st.bankName || r.bank || '' }); box.className = 'zf-res ok'; box.innerHTML = `${ic('ok', 20)}<span><b>${esc(r.bank || '')}</b> ${esc(r.branch || '')}<br><small>${esc([r.city, r.state].filter(Boolean).join(', '))}</small></span>`; } catch (x) { box.className = 'zf-res bad'; box.textContent = x.message; } };
      const f = document.getElementById('zb2'); f.onsubmit = (e) => { e.preventDefault(); const c = i.value.trim(); if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(c)) return err('Enter a valid IFSC code.'); setAdd({ ifsc: c }); go('payout-add/bank/review'); };
    }
    const sv = document.getElementById('zsave');
    if (sv) sv.onclick = async () => { sv.disabled = true; try { const body = kind === 'upi' ? { method: 'upi', holderName: st.holder, upi: st.upi } : { method: 'bank', holderName: st.holder, bankName: st.bankName, accountNumber: st.acc, ifsc: st.ifsc };
      const r = await api('/payout-accounts', { method: 'POST', body }); F.set({ add: { kind, masked: r.masked || (kind === 'upi' ? st.upi : maskTail(st.acc)) } }); window.flash && window.flash('success', 'Payout method saved'); go('payout-add/done'); } catch (x) { sv.disabled = false; err(x.message); } };
  };

  // ---------- Withdraw: amount -> method -> preview (fees, GST) -> confirm -> done ----------
  const WD = ['Amount', 'Payout method', 'Preview', 'Done'];
  P.withdraw = async (arg) => {
    const step = String(arg || '').split('/')[0]; const st = F.get().wd || {};
    const { a, s, w } = await settings(); const em = enabledMethods(s); const ok = a.filter((x) => em.includes(x.method));
    if (step === 'done') { const d = st.done; if (!d) { go('withdrawals'); return ''; } return `<div class="zf-wrap">${steps(WD, 4)}<div class="zf-done">${ic('ok', 56)}<h1>Withdrawal requested</h1><p>Your request <b>${esc(d.code)}</b> is <b>${esc(String(d.status).replace('_', ' '))}</b>. It is only marked paid after the payment is confirmed.</p>${kv([['Amount', money(d.amount)], ['You receive', money(d.net)], ['To', esc(d.to)]])}<div class="zf-actions c"><a class="zf-btn" href="#/withdrawals">View withdrawal history</a><a class="zf-btn ghost" href="#/payout">Back to Payout</a></div></div></div>`; }
    if (!ok.length) return `${head('Withdraw money')}<div class="zf-note warn">${ic('warn', 18)}<span>Add a payout method first.</span></div><div class="zf-actions c"><a class="zf-btn" href="#/payout-add/${em.includes('upi') || !em.length ? 'upi' : 'bank'}">Add payout method</a><a class="zf-btn ghost" href="#/payout">Back</a></div>`;
    if (!step) {
      return `<div class="zf-wrap">${steps(WD, 0)}${head('How much do you want to withdraw?', 'Step 1 of 4')}<div class="zf-hero small"><div><small>Available</small><b>${money(w.available)}</b></div><div><small>Minimum</small><b>${money(s.min)}</b></div><div><small>Maximum</small><b>${money(s.max)}</b></div></div>
      <form id="wf1" class="zf-form"><label>Amount (INR)</label><input id="wa" type="number" inputmode="decimal" min="${Number(s.min) || 1}" max="${Math.min(Number(s.max) || 1e9, Number(w.available) || 0) || ''}" step="0.01" required value="${esc(st.amount || '')}" placeholder="0.00"><div class="zf-chips">${[500, 1000, 2000, 5000].filter((n) => n <= Number(w.available)).map((n) => `<button type="button" class="zf-chip" data-n="${n}" data-confirm="off">${money(n)}</button>`).join('')}<button type="button" class="zf-chip" data-n="${Number(w.available)}" data-confirm="off">All ${money(w.available)}</button></div><div id="err" class="err"></div>${nav({ cancel: 'payout', next: '<button class="zf-btn" data-confirm="off">Continue</button>' })}</form></div>`;
    }
    if (!st.amount) { go('withdraw'); return ''; }
    if (step === 'method') {
      return `<div class="zf-wrap">${steps(WD, 1)}${head('Where should we send it?', 'Step 2 of 4. Choose one saved payout method.')}<div class="zf-list pick">${ok.map((x) => `<label class="zf-row sel"><input type="radio" name="pm" value="${x.id}" ${String(st.acct) === String(x.id) ? 'checked' : ''}>${ic(x.method === 'upi' ? 'upi' : 'bank', 24)}<div><b>${esc(x.masked)}</b><small>${x.method === 'upi' ? 'UPI' : 'Bank transfer'} - ${esc(x.holder_name)}</small></div></label>`).join('')}</div>
      <div class="zf-links"><a href="#/payout-add/upi">Add UPI ID</a><a href="#/payout-add/bank">Add bank account</a><a href="#/giftcards">Use gift card instead</a></div><div id="err" class="err"></div>${nav({ back: 'withdraw', cancel: 'payout', next: '<button class="zf-btn" id="wn" data-confirm="off">Continue to preview</button>' })}</div>`;
    }
    const acct = ok.find((x) => String(x.id) === String(st.acct)); if (!acct) { go('withdraw/method'); return ''; }
    const amt = Number(st.amount); const c = calc(amt, s);
    if (step === 'preview') {
      return `<div class="zf-wrap">${steps(WD, 2)}${head('Preview your withdrawal', 'Step 3 of 4. Nothing is sent until you press Withdraw and confirm.')}
      <div class="zf-bill"><div class="zf-kv">${[['Withdrawal amount', money(amt)], ['Platform fee', '- ' + money(c.plat)], ['RBI / payment fee', '- ' + money(c.rbi)], [`GST ${s.gst_percent || 0}%`, '- ' + money(c.gst)]].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}<div class="total"><span>You will receive</span><b>${money(c.net)}</b></div></div>
      <div class="zf-kv"><div><span>Payout to</span><b>${esc(acct.masked)}</b></div><div><span>Account holder</span><b>${esc(acct.holder_name)}</b></div><div><span>Processing time</span><b>${esc(s.processing_time || '-')}</b></div></div></div>
      ${c.net <= 0 ? `<div class="zf-note warn">${ic('warn', 18)}<span>Fees are higher than the amount. Go back and enter a larger amount.</span></div>` : ''}
      <label class="zf-check"><input type="checkbox" id="wchk"> I checked the amount and payout details. I understand the withdrawal is final once paid.</label><div id="err" class="err"></div>
      ${nav({ back: 'withdraw/method', cancel: 'payout', next: `<button class="zf-btn" id="wgo" disabled data-confirm="Withdraw ${money(amt)} to ${esc(acct.masked)}? You will receive ${money(c.net)}.">Withdraw ${money(amt)}</button>` })}</div>`;
    }
    go('withdraw'); return '';
  };
  P.withdraw.bind = async (arg) => {
    const step = String(arg || '').split('/')[0]; const st = F.get().wd || {}; const set = (o) => F.set({ wd: { ...(F.get().wd || {}), ...o } });
    const err = (m) => { const e = document.getElementById('err'); if (e) e.textContent = m; };
    document.querySelectorAll('[data-zf-cancel]').forEach((a) => a.addEventListener('click', () => F.clear()));
    if (!step && document.getElementById('wf1')) {
      document.querySelectorAll('.zf-chip').forEach((b) => { b.onclick = () => { document.getElementById('wa').value = b.dataset.n; }; });
      document.getElementById('wf1').onsubmit = (e) => { e.preventDefault(); const v = Number(val('wa')); const inp = document.getElementById('wa'); if (!(v > 0)) return err('Enter an amount.'); if (inp.min && v < Number(inp.min)) return err(`Minimum withdrawal is ${money(inp.min)}.`); if (inp.max && v > Number(inp.max)) return err(`You can withdraw up to ${money(inp.max)} right now.`); set({ amount: v, idem: (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random() }); go('withdraw/method'); };
    }
    if (step === 'method') document.getElementById('wn').onclick = () => { const c = document.querySelector('input[name=pm]:checked'); if (!c) return err('Choose a payout method.'); set({ acct: c.value }); go('withdraw/preview'); };
    if (step === 'preview') {
      const chk = document.getElementById('wchk'); const g = document.getElementById('wgo'); const { a, s } = await settings(); const acct = a.find((x) => String(x.id) === String(st.acct)); const c = calc(Number(st.amount), s);
      chk.onchange = () => { g.disabled = !chk.checked || c.net <= 0; };
      g.onclick = async () => { g.disabled = true; try { const r = await api('/withdrawals', { method: 'POST', idem: st.idem, body: { bankAccountId: st.acct, amount: st.amount } }); set({ done: { code: r.withdrawal_code, status: r.status, amount: Number(st.amount), net: c.net, to: acct ? acct.masked : '' } }); window.flash && window.flash('success', 'Withdrawal requested'); go('withdraw/done'); } catch (x) { g.disabled = false; err(x.message); } };
    }
  };
  // legacy links keep working
  P['payout-methods'] = P.payout; P['payout-methods'].bind = P.payout.bind;
  window.addEventListener('hashchange', () => { const p = location.hash.replace(/^#\/?/, '').split('/')[0]; if (!['payout-add', 'withdraw'].includes(p)) { const d = F.get(); if (d.add || d.wd) { if (!(d.wd && d.wd.done && p === 'withdrawals')) F.clear(); } } });
})();
