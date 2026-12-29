'use strict';
// Release 2.1 (loaded last): seller tools hub, personal preferences, command palette, keyboard shortcuts, dashboard widgets, site notice.
(() => {
  const go = (h) => { location.hash = '#/' + h; };
  const n = (v) => Number(v) || 0;
  const date = (d) => { try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
  const I = {
    tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    calc: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4"/>',
    goal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    note: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    medal: '<circle cx="12" cy="14" r="6"/><path d="M8.5 3 12 9l3.5-6M12 11v6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    key: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    down: '<path d="M12 4v11m0 0-4-4m4 4 4-4M4 20h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  };
  const ic = (k, s = 22) => `<svg class="zf-i" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;
  const head = (t, sub) => `<div class="zf-head"><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const back = '<p class="zf-links"><a href="#/tools">All tools</a></p>';
  const wrapp = (h) => `<div class="zf-wrap wide">${h}</div>`;
  const fail = (e) => alert(e.message || 'Something went wrong');
  const bar = (p) => `<div class="z21-bar"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;

  // ---------- menu ----------
  const TOOLS = [
    ['tools', 'Tools Hub', 'tools'], ['summary', 'Earnings Summary', 'chart'], ['calculator', 'Fee Calculator', 'calc'], ['goals', 'Savings Goals', 'goal'],
    ['achievements', 'Achievements', 'medal'], ['notes', 'My Notes', 'note'], ['favorites', 'Favourite Brands', 'star'], ['downloads', 'Downloads', 'down'],
    ['feedback', 'Feedback and Ideas', 'chat'], ['appearance', 'Appearance and Options', 'sliders'], ['shortcuts', 'Keyboard Shortcuts', 'key'],
  ];
  if (typeof MENU !== 'undefined') { Object.assign(IC, Object.fromEntries(TOOLS.map(([, , k]) => [k, I[k]]))); MENU.splice(MENU.length - 1, 0, ['TOOLS', TOOLS]); }

  // ---------- preferences: apply instantly, saved on the server ----------
  const PK = 'zv_prefs';
  const loadLocal = () => { try { return JSON.parse(localStorage.getItem(PK) || '{}'); } catch { return {}; } };
  let PREFS = loadLocal();
  const ACC = { green: ['#16a34a', '#15803d'], blue: ['#2563eb', '#1d4ed8'], violet: ['#7c3aed', '#6d28d9'], orange: ['#ea580c', '#c2410c'], rose: ['#e11d48', '#be123c'] };
  function applyPrefs() {
    const r = document.documentElement; const a = ACC[PREFS.accent] || ACC.green;
    r.style.setProperty('--g', a[0]); r.style.setProperty('--g2', a[1]);
    r.classList.toggle('z21-compact', PREFS.density === 'compact'); r.dataset.zfont = PREFS.font || 'normal'; r.classList.toggle('z21-calm', PREFS.motion === 'off'); r.classList.toggle('z21-hide', PREFS.currency_hide === 'on');
    window.__zvConfirmOff = PREFS.confirm === 'off';
  }
  async function savePrefs(patch) {
    PREFS = { ...PREFS, ...patch }; try { localStorage.setItem(PK, JSON.stringify(PREFS)); } catch { /* private mode */ } applyPrefs();
    try { await api('/prefs', { method: 'PUT', body: patch }); } catch (e) { fail(e); }
  }
  applyPrefs();

  // ---------- tools hub ----------
  P.tools = async () => {
    const cards = TOOLS.slice(1).map(([k, l, i]) => [k, l, i, ({
      summary: 'Twelve months of earnings, payouts and approval rate.', calculator: 'See fees and what you receive before you withdraw.', goals: 'Save towards something and track progress.', achievements: 'Badges, level and your daily streak.',
      notes: 'Private notes only you can see.', favorites: 'Pin the gift card brands you use most.', downloads: 'CSV statements, listings export and receipts.', feedback: 'Tell us what to improve or request a feature.',
      appearance: 'Accent colour, density, text size, motion and more.', shortcuts: 'Move around faster with the keyboard.' })[k]]);
    return wrapp(head('Tools', 'Everything that makes selling and saving easier, in one place.') + `<div class="zf-cards">${cards.map(([k, l, i, d]) => `<a class="zf-card" href="#/${k}">${ic(i)}<div><b>${l}</b><small>${d}</small></div></a>`).join('')}</div>`);
  };

  // ---------- summary ----------
  P.summary = async () => {
    const s = await api('/summary'); const max = Math.max(1, ...s.series.map((m) => Math.max(m.earned, m.withdrawn)));
    const w = 560, h = 190, bw = w / s.series.length;
    const svg = `<svg class="z21-chart" viewBox="0 0 ${w} ${h + 24}" role="img" aria-label="Earnings and withdrawals by month">${s.series.map((m, i) => {
      const e = (m.earned / max) * h, wd = (m.withdrawn / max) * h; const x = i * bw;
      return `<rect x="${x + 6}" y="${h - e}" width="${bw / 2 - 7}" height="${e}" rx="3" fill="var(--g)"><title>${m.month}: earned ${money(m.earned)}</title></rect><rect x="${x + bw / 2}" y="${h - wd}" width="${bw / 2 - 7}" height="${wd}" rx="3" fill="#94a3b8"><title>${m.month}: withdrawn ${money(m.withdrawn)}</title></rect><text x="${x + bw / 2}" y="${h + 16}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".6">${m.month.slice(5)}</text>`;
    }).join('')}</svg>`;
    const l = s.listings;
    return wrapp(head('Earnings summary', 'Your last 12 months.') + back + `<div class="zf-hero"><div><small>Lifetime earnings</small><b>${money(s.wallet.e)}</b></div><div><small>Available</small><b>${money(s.wallet.a)}</b></div><div><small>Withdrawn</small><b>${money(s.wallet.w)}</b></div></div>
    <div class="card"><div class="z21-legend"><span><i style="background:var(--g)"></i>Earned</span><span><i style="background:#94a3b8"></i>Withdrawn</span></div>${svg}</div>
    <div class="grid"><div class="card"><small>Listings</small><h2>${l.total}</h2></div><div class="card"><small>Paid</small><h2>${l.paid}</h2></div><div class="card"><small>Rejected</small><h2>${l.rejected}</h2></div><div class="card"><small>Approval rate</small><h2>${s.approval_rate === null ? '-' : s.approval_rate + '%'}</h2></div><div class="card"><small>Day streak</small><h2>${s.streak}</h2></div><div class="card"><small>Level</small><h2>${s.level}</h2></div></div>`);
  };

  // ---------- calculator ----------
  P.calculator = async () => {
    const st = await api('/withdrawal-settings'); window.__zcs = st;
    return wrapp(head('Fee calculator', 'Check what you will receive before you withdraw.') + back + `<div class="zf-form"><label for="cal">Amount (INR)</label><input id="cal" type="number" inputmode="decimal" min="1" placeholder="1000" autocomplete="off"><div class="zf-chips">${[500, 1000, 2500, 5000, 10000].map((v) => `<button type="button" class="zf-chip" data-a="${v}">${money(v)}</button>`).join('')}</div><div id="calout"></div></div>
    <p class="zf-note"><span>Fees follow the current settings from the admin. The final numbers are always shown again on the withdrawal preview page.</span></p>`);
  };
  P.calculator.bind = () => {
    const s = window.__zcs; const out = document.getElementById('calout'); const inp = document.getElementById('cal');
    const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
    const draw = () => {
      const a = n(inp.value); if (!(a > 0)) { out.innerHTML = ''; return; }
      const pc = (p) => r2(a * n(p) / 100); const plat = r2(n(s.platform_fee_flat) + pc(s.platform_fee_percent)); const rbi = r2(n(s.rbi_fee_flat) + pc(s.rbi_fee_percent)); const gst = pc(s.gst_percent); const net = r2(a - plat - rbi - gst);
      const warn = a < n(s.min) ? `<p class="zf-res bad">Minimum withdrawal is ${money(s.min)}</p>` : a > n(s.max) ? `<p class="zf-res bad">Maximum per withdrawal is ${money(s.max)}</p>` : '';
      out.innerHTML = `${warn}<div class="zf-kv"><div><span>Amount</span><b>${money(a)}</b></div><div><span>Platform fee</span><b>- ${money(plat)}</b></div><div><span>RBI / bank fee</span><b>- ${money(rbi)}</b></div><div><span>GST (${n(s.gst_percent)}%)</span><b>- ${money(gst)}</b></div><div class="total"><span>You receive</span><b>${money(net)}</b></div></div>`;
    };
    inp.oninput = draw; document.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => { inp.value = b.dataset.a; draw(); }; });
  };

  // ---------- goals ----------
  P.goals = async () => {
    const rows = await api('/goals');
    return wrapp(head('Savings goals', 'Pick a target and track how close you are.') + back + `<div class="zf-form"><label for="gt">Goal</label><input id="gt" maxlength="80" placeholder="New phone"><label for="ga">Target amount (INR)</label><input id="ga" type="number" min="1" inputmode="decimal"><label for="gd">Target date (optional)</label><input id="gd" type="date"><div class="zf-actions"><span></span><button class="zf-btn" id="gadd">Add goal</button></div></div>
    <h2 class="zf-h2">Your goals</h2>${rows.length ? `<div class="zf-list">${rows.map((g) => { const p = Math.round(n(g.saved) / n(g.target) * 100); return `<div class="zf-row z21-goal ${g.done ? 'done' : ''}"><div><b>${esc(g.title)}</b><small>${money(g.saved)} of ${money(g.target)}${g.due ? ' - by ' + date(g.due) : ''}</small>${bar(p)}</div><div class="z21-acts"><button class="zf-chip" data-gs="${g.id}" data-t="${n(g.target)}">Update saved</button><button class="zf-chip" data-gd="${g.id}" data-d="${g.done ? 0 : 1}">${g.done ? 'Reopen' : 'Done'}</button><button class="zf-chip" data-gx="${g.id}" aria-label="Delete">${ic('trash', 16)}</button></div></div>`; }).join('')}</div>` : '<div class="zf-empty">No goals yet. Add your first one above.</div>'}`);
  };
  P.goals.bind = () => {
    document.getElementById('gadd').onclick = async () => { try { await api('/goals', { method: 'POST', body: { title: gt.value, target: n(ga.value), due: gd.value || undefined } }); route(); } catch (e) { fail(e); } };
    document.querySelectorAll('[data-gs]').forEach((b) => { b.onclick = async () => { const v = prompt('How much have you saved so far (INR)?'); if (v === null) return; try { const sv = n(v); await api('/goals/' + b.dataset.gs, { method: 'PUT', body: { saved: sv, done: sv >= n(b.dataset.t) ? true : undefined } }); route(); } catch (e) { fail(e); } }; });
    document.querySelectorAll('[data-gd]').forEach((b) => { b.onclick = async () => { try { await api('/goals/' + b.dataset.gd, { method: 'PUT', body: { done: b.dataset.d === '1' } }); route(); } catch (e) { fail(e); } }; });
    document.querySelectorAll('[data-gx]').forEach((b) => { b.onclick = async () => { try { await api('/goals/' + b.dataset.gx, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  // ---------- notes ----------
  P.notes = async () => {
    const rows = await api('/notes');
    return wrapp(head('My notes', 'Private. Only you can see these.') + back + `<div class="zf-form"><label for="nb">New note</label><textarea id="nb" rows="3" maxlength="1000" placeholder="Reminder, listing idea, anything"></textarea><div class="zf-actions"><span></span><button class="zf-btn" id="nadd">Save note</button></div></div><h2 class="zf-h2">Saved notes</h2>${rows.length ? `<div class="zf-list">${rows.map((x) => `<div class="zf-row ${x.pinned ? 'z21-pin' : ''}"><div><b style="white-space:pre-wrap;font-weight:500">${esc(x.body)}</b><small>${x.pinned ? 'Pinned - ' : ''}${date(x.created_at)}</small></div><div class="z21-acts"><button class="zf-chip" data-np="${x.id}" data-v="${x.pinned ? 0 : 1}">${x.pinned ? 'Unpin' : 'Pin'}</button><button class="zf-chip" data-nx="${x.id}" aria-label="Delete">${ic('trash', 16)}</button></div></div>`).join('')}</div>` : '<div class="zf-empty">No notes yet.</div>'}`);
  };
  P.notes.bind = () => {
    document.getElementById('nadd').onclick = async () => { try { await api('/notes', { method: 'POST', body: { body: nb.value } }); route(); } catch (e) { fail(e); } };
    document.querySelectorAll('[data-np]').forEach((b) => { b.onclick = async () => { try { await api('/notes/' + b.dataset.np, { method: 'PUT', body: { pinned: b.dataset.v === '1' } }); route(); } catch (e) { fail(e); } }; });
    document.querySelectorAll('[data-nx]').forEach((b) => { b.onclick = async () => { try { await api('/notes/' + b.dataset.nx, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  // ---------- favourite brands ----------
  const brandRows = (rows) => rows.length ? `<div class="z21-brands">${rows.map((b) => `<button type="button" class="z21-brand ${b.fav ? 'on' : ''}" data-fb="${esc(b.slug)}" aria-pressed="${b.fav ? 'true' : 'false'}"><img src="/gift-card-images/${esc(b.slug)}.${esc(b.image_ext || 'png')}" alt="" loading="lazy"><span>${esc(b.name)}</span><i>${ic('star', 16)}</i></button>`).join('')}</div>` : '<div class="zf-empty">No brands found.</div>';
  P.favorites = async () => wrapp(head('Favourite brands', 'Tap the star to pin a brand. Pinned brands stay on top.') + back + `<div class="zf-form"><label for="fq">Search brands</label><input id="fq" placeholder="Amazon, Myntra, Zomato" autocomplete="off"></div><div id="fres" style="margin-top:14px">${brandRows(await api('/brands'))}</div>`);
  P.favorites.bind = () => {
    const box = document.getElementById('fres'); let t;
    const wire = () => box.querySelectorAll('[data-fb]').forEach((b) => { b.onclick = async () => { try { const r = await api('/favorites/toggle', { method: 'POST', body: { ref: b.dataset.fb } }); b.classList.toggle('on', r.favorite); b.setAttribute('aria-pressed', r.favorite); } catch (e) { fail(e); } }; });
    wire(); document.getElementById('fq').oninput = (e) => { clearTimeout(t); t = setTimeout(async () => { box.innerHTML = brandRows(await api('/brands?q=' + encodeURIComponent(e.target.value))); wire(); }, 250); };
  };

  // ---------- achievements ----------
  P.achievements = async () => {
    const s = await api('/summary'); const have = s.badges.filter((b) => b.earned).length; const pct = Math.round(Math.min(1, s.xp / s.next_level_xp) * 100);
    return wrapp(head('Achievements', `${have} of ${s.badges.length} badges earned.`) + back + `<div class="zf-hero"><div><small>Level</small><b>${s.level}</b></div><div><small>XP</small><b>${s.xp} / ${s.next_level_xp}</b></div><div><small>Day streak</small><b>${s.streak}</b></div></div>${bar(pct)}<div class="z21-badges">${s.badges.map((b) => `<div class="z21-badge ${b.earned ? 'on' : ''}">${ic('medal', 26)}<b>${esc(b.title)}</b><small>${esc(b.hint)}</small>${b.earned ? '<em>Earned</em>' : bar(b.progress * 100)}</div>`).join('')}</div>`);
  };

  // ---------- downloads ----------
  P.downloads = async () => wrapp(head('Downloads', 'Your own records as files.') + back + `<div class="zf-cards">${[['/api/statement.csv', 'Wallet statement (CSV)', 'Every credit and debit on your wallet.'], ['/api/listings-export', 'Listings export (CSV)', 'All your listings and their status.'], ['/api/wallet-statement', 'Printable statement', 'Open and use Print to save as PDF.']].map(([u, t, d]) => `<a class="zf-card" href="${u}" target="_blank" rel="noopener">${ic('down')}<div><b>${t}</b><small>${d}</small></div></a>`).join('')}</div><p class="zf-note"><span>Receipts for each paid withdrawal are on the Withdrawal History page.</span></p>`);

  // ---------- feedback ----------
  P.feedback = async () => {
    const rows = await api('/feedback');
    return wrapp(head('Feedback and ideas', 'Help us improve. We read every message.') + back + `<div class="zf-form"><label for="fk">Type</label><select id="fk"><option value="feedback">General feedback</option><option value="feature">Feature request</option><option value="bug">Something is broken</option></select><label>Rating (optional)</label><div class="z21-stars" id="fr">${[1, 2, 3, 4, 5].map((i) => `<button type="button" data-r="${i}" aria-label="${i} stars">${ic('star', 24)}</button>`).join('')}</div><label for="fb">Your message</label><textarea id="fb" rows="4" maxlength="1500"></textarea><div class="zf-actions"><span></span><button class="zf-btn" id="fsend">Send</button></div></div><h2 class="zf-h2">Your earlier messages</h2>${rows.length ? `<div class="zf-list">${rows.map((x) => `<div class="zf-row"><div><b style="font-weight:500">${esc(x.body)}</b><small>${esc(x.kind)} - ${esc(x.status)} - ${date(x.created_at)}${x.admin_note ? ' - Reply: ' + esc(x.admin_note) : ''}</small></div></div>`).join('')}</div>` : '<div class="zf-empty">Nothing sent yet.</div>'}`);
  };
  P.feedback.bind = () => {
    let rate = null; document.querySelectorAll('#fr [data-r]').forEach((b) => { b.onclick = () => { rate = Number(b.dataset.r); document.querySelectorAll('#fr [data-r]').forEach((x) => x.classList.toggle('on', Number(x.dataset.r) <= rate)); }; });
    document.getElementById('fsend').onclick = async () => { try { await api('/feedback', { method: 'POST', body: { kind: fk.value, rating: rate || undefined, body: fb.value } }); alert('Thank you. Your message was sent.'); route(); } catch (e) { fail(e); } };
  };

  // ---------- appearance ----------
  const sw = (id, label, v, opts) => `<label for="${id}">${label}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const WLAB = { balance: 'Balance', actions: 'Quick actions', goals: 'Goals', tip: 'Tip of the day', recent: 'Recent activity', achievements: 'Level and badges' };
  P.appearance = async () => {
    try { const r = await api('/prefs'); PREFS = { ...r.prefs }; localStorage.setItem(PK, JSON.stringify(PREFS)); applyPrefs(); } catch { /* use local copy */ }
    const w = PREFS.widgets || Object.keys(WLAB);
    return wrapp(head('Appearance and options', 'Saved to your account and used on every device.') + back + `<div class="zf-form">
      <label>Accent colour</label><div class="z21-acc">${Object.keys(ACC).map((k) => `<button type="button" data-acc="${k}" class="${(PREFS.accent || 'green') === k ? 'on' : ''}" style="background:${ACC[k][0]}" aria-label="${k}"></button>`).join('')}</div>
      ${sw('pd', 'Layout density', PREFS.density || 'comfortable', [['comfortable', 'Comfortable'], ['compact', 'Compact']])}
      ${sw('pf', 'Text size', PREFS.font || 'normal', [['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']])}
      ${sw('pm', 'Animations', PREFS.motion || 'on', [['on', 'On'], ['off', 'Reduced']])}
      ${sw('pc', 'Ask before important actions', PREFS.confirm || 'on', [['on', 'Yes, show Confirm / Cancel'], ['off', 'No']])}
      ${sw('ph', 'Hide money amounts (blur)', PREFS.currency_hide || 'off', [['off', 'Show'], ['on', 'Blur amounts']])}
      ${sw('ps', 'Open this page after login', PREFS.start || 'dashboard', [['dashboard', 'Dashboard'], ['sell', 'Sell'], ['listings', 'My listings'], ['wallet', 'Wallet'], ['tools', 'Tools']])}
      <label>Dashboard sections</label>${Object.keys(WLAB).map((k) => `<label class="zf-check"><input type="checkbox" data-w="${k}" ${w.includes(k) ? 'checked' : ''}> ${WLAB[k]}</label>`).join('')}</div>`);
  };
  P.appearance.bind = () => {
    document.querySelectorAll('[data-acc]').forEach((b) => { b.onclick = () => { document.querySelectorAll('[data-acc]').forEach((x) => x.classList.toggle('on', x === b)); savePrefs({ accent: b.dataset.acc }); }; });
    const m = { pd: 'density', pf: 'font', pm: 'motion', pc: 'confirm', ph: 'currency_hide', ps: 'start' };
    Object.entries(m).forEach(([id, k]) => { document.getElementById(id).onchange = (e) => savePrefs({ [k]: e.target.value }); });
    document.querySelectorAll('[data-w]').forEach((c) => { c.onchange = () => savePrefs({ widgets: [...document.querySelectorAll('[data-w]:checked')].map((x) => x.dataset.w) }); });
  };

  // ---------- shortcuts ----------
  const KEYS = [['g then d', 'Dashboard', 'dashboard'], ['g then s', 'Sell', 'sell'], ['g then l', 'My listings', 'listings'], ['g then w', 'Wallet', 'wallet'], ['g then p', 'Payout', 'payout'], ['g then t', 'Tools', 'tools'], ['g then h', 'Help', 'help']];
  P.shortcuts = async () => wrapp(head('Keyboard shortcuts', 'Works on a computer keyboard.') + back + `<div class="zf-kv"><div><span>Open search and quick jump</span><b><kbd>Ctrl</kbd> + <kbd>K</kbd></b></div><div><span>Close any popup</span><b><kbd>Esc</kbd></b></div>${KEYS.map(([k, l]) => `<div><span>${l}</span><b>${k.replace('g', '<kbd>g</kbd>').replace(/ then (\w)/, ' then <kbd>$1</kbd>')}</b></div>`).join('')}</div>`);

  // ---------- command palette ----------
  let pal = null;
  function closePal() { if (pal) { pal.remove(); pal = null; } }
  function openPal() {
    if (pal || !S.user) return;
    const items = MENU.flatMap(([g, list]) => list.map(([k, l]) => ({ k, l, g })));
    pal = document.createElement('div'); pal.className = 'zv-cf z21-pal'; pal.innerHTML = `<div class="zv-cf-box z21-palbox" role="dialog" aria-label="Quick jump"><input id="zpq" placeholder="Jump to a page..." autocomplete="off"><div id="zpl"></div></div>`;
    document.body.appendChild(pal); const q = pal.querySelector('#zpq'); const list = pal.querySelector('#zpl'); let sel = 0; let cur = [];
    const draw = () => { const t = q.value.trim().toLowerCase(); cur = items.filter((i) => !t || i.l.toLowerCase().includes(t) || i.g.toLowerCase().includes(t)).slice(0, 12); sel = Math.min(sel, Math.max(0, cur.length - 1)); list.innerHTML = cur.map((i, x) => `<a href="#/${i.k}" class="${x === sel ? 'on' : ''}"><b>${esc(i.l)}</b><small>${esc(i.g)}</small></a>`).join('') || '<div class="zf-empty">No page matches.</div>'; };
    q.oninput = () => { sel = 0; draw(); };
    q.onkeydown = (e) => { if (e.key === 'ArrowDown') { sel = Math.min(cur.length - 1, sel + 1); draw(); e.preventDefault(); } else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); } else if (e.key === 'Enter' && cur[sel]) { go(cur[sel].k); closePal(); } };
    pal.onclick = (e) => { if (e.target === pal || e.target.closest('a')) closePal(); };
    draw(); q.focus();
  }
  let gKey = 0;
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '') || (e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal ? closePal() : openPal(); return; }
    if (e.key === 'Escape') { closePal(); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || !S.user) return;
    if (gKey && Date.now() - gKey < 1200) { const hit = KEYS.find(([k]) => k.endsWith(' ' + e.key.toLowerCase())); gKey = 0; if (hit) go(hit[2]); return; }
    if (e.key === 'g') gKey = Date.now();
  });

  // ---------- dashboard widgets ----------
  const TIPS = ['Clear screenshots get approved faster. Make sure the full page is visible.', 'Add a UPI ID once and every withdrawal becomes a two-tap job.', 'Never share a password, OTP or gift card code with anyone, including support.', 'Set a savings goal. People with a goal withdraw more carefully.', 'Check the fee calculator before a large withdrawal.', 'Bulk submission saves time when you have many listings.', 'Turn on Telegram notifications to hear about approvals instantly.', 'Pin your favourite brands so they are always at the top.'];
  const dash1 = P.dashboard;
  P.dashboard = async (...a) => {
    const html = await dash1(...a); let w = PREFS.widgets || Object.keys(WLAB); let extra = '';
    try {
      if (w.includes('actions')) extra += `<div class="z21-qa">${[['sell', 'Sell a service', 'plus'], ['withdraw', 'Withdraw', 'wallet'], ['calculator', 'Fee calculator', 'calc'], ['goals', 'Goals', 'goal'], ['tools', 'All tools', 'tools']].map(([k, l, i]) => `<a href="#/${k}" class="zf-chip">${l}</a>`).join('')}</div>`;
      if (w.includes('tip')) extra += `<div class="card z21-tip">${ic('bulb')}<div><b>Tip of the day</b><p>${TIPS[Math.floor(Date.now() / 86400000) % TIPS.length]}</p></div></div>`;
      if (w.includes('goals')) { const g = (await api('/goals')).filter((x) => !x.done).slice(0, 2); if (g.length) extra += `<div class="card"><b>Goals</b>${g.map((x) => `<p style="margin:10px 0 0">${esc(x.title)} <small>${money(x.saved)} of ${money(x.target)}</small>${bar(n(x.saved) / n(x.target) * 100)}</p>`).join('')}<p style="margin:12px 0 0"><a href="#/goals">Manage goals</a></p></div>`; }
      if (w.includes('achievements')) { const s = await api('/summary'); extra += `<div class="card"><b>Level ${s.level}</b> <small>${s.badges.filter((b) => b.earned).length} badges - ${s.streak} day streak</small>${bar(Math.min(1, s.xp / s.next_level_xp) * 100)}<p style="margin:12px 0 0"><a href="#/achievements">See badges</a></p></div>`; }
    } catch { /* widgets are optional */ }
    return html.replace(/(<h1>Dashboard<\/h1>)/, `$1<div class="z21-dash">${extra}</div>`);
  };


  // ---------- step pages: support ticket (3 pages) and gift card withdrawal review ----------
  const SS = (k) => ({ get() { try { return JSON.parse(sessionStorage.getItem(k) || '{}'); } catch { return {}; } }, set(o) { try { sessionStorage.setItem(k, JSON.stringify({ ...this.get(), ...o })); } catch { /* private mode */ } }, clear() { try { sessionStorage.removeItem(k); } catch { /* ignore */ } } });
  const TK = SS('zvt'); const CATS = [['listing', 'My listing', 'A listing was rejected or is stuck'], ['payment', 'Payment', 'A payment or amount looks wrong'], ['withdrawal', 'Withdrawal', 'A payout is late or failed'], ['account', 'Account', 'Login, profile or security'], ['technical', 'Technical problem', 'Something is broken'], ['other', 'Something else', 'Anything not listed']];
  const stepBar = (list, cur) => `<ol class="zf-steps">${list.map((x, i) => `<li class="${i < cur ? 'done' : i === cur ? 'on' : ''}"><b>${i < cur ? ic('check', 14) : i + 1}</b><span>${x}</span></li>`).join('')}</ol>`;
  const TS = ['Topic', 'Details', 'Review'];
  P['ticket-new'] = async (a, qs) => {
    const lid = qs && qs.get ? qs.get('listing') : null; if (lid) TK.set({ listing: lid, cat: 'listing' });
    return wrapp(head('Contact support', 'Three short steps.') + stepBar(TS, 0) + `<div class="zf-cards">${CATS.map(([k, l, d]) => `<a class="zf-card" href="#/ticket-details" data-tc="${k}">${ic('chat')}<div><b>${l}</b><small>${d}</small></div></a>`).join('')}</div><p class="zf-links"><a href="#/tickets">My tickets</a><a href="#/help">Help center</a></p>`);
  };
  P['ticket-new'].bind = () => { document.querySelectorAll('[data-tc]').forEach((a) => { a.onclick = () => TK.set({ cat: a.dataset.tc }); }); };
  P['ticket-details'] = async () => {
    const d = TK.get(); if (!d.cat) { go('ticket-new'); return ''; }
    const c = await api('/support-context').catch(() => ({ rejected: [] }));
    return wrapp(head('Describe the problem', CATS.find((x) => x[0] === d.cat)[1]) + stepBar(TS, 1) + `<div class="zf-form"><label for="tsub">Subject</label><input id="tsub" maxlength="200" value="${esc(d.subject || '')}" placeholder="Short summary">${d.cat === 'listing' || (c.rejected || []).length ? `<label for="tli">Related rejected listing (optional)</label><select id="tli"><option value="">None</option>${(c.rejected || []).map((l) => `<option value="${l.id}" ${d.listing === l.id ? 'selected' : ''}>${esc(l.listing_code)} - ${esc(l.rejection_reason || '')}</option>`).join('')}</select>` : ''}<label for="tbd">Message</label><textarea id="tbd" rows="6" maxlength="4000" placeholder="What happened? Add listing or withdrawal codes if you have them.">${esc(d.body || '')}</textarea><p class="zf-note warn"><span>Never write your password, OTP or a gift card code here.</span></p><div id="terr" class="zf-res"></div><div class="zf-actions"><a class="zf-btn sec" href="#/ticket-new">Back</a><a class="zf-btn ghost" href="#/tickets" data-zf-cancel>Cancel</a><button class="zf-btn" id="tnx">Review</button></div></div>`);
  };
  P['ticket-details'].bind = () => {
    const nx = document.getElementById('tnx'); if (!nx) return;
    document.querySelector('[data-zf-cancel]').onclick = () => TK.clear();
    nx.onclick = () => { const s = tsub.value.trim(); const b = tbd.value.trim(); const er = document.getElementById('terr'); if (s.length < 3) { er.className = 'zf-res bad'; er.textContent = 'Please add a subject'; return; } if (b.length < 10) { er.className = 'zf-res bad'; er.textContent = 'Please describe the problem in a few words'; return; } TK.set({ subject: s, body: b, listing: (document.getElementById('tli') || {}).value || null }); go('ticket-review'); };
  };
  P['ticket-review'] = async () => {
    const d = TK.get(); if (!d.cat || !d.subject) { go('ticket-new'); return ''; }
    return wrapp(head('Check and send', 'You can still go back and change anything.') + stepBar(TS, 2) + `<div class="zf-kv"><div><span>Topic</span><b>${esc((CATS.find((x) => x[0] === d.cat) || [])[1])}</b></div><div><span>Subject</span><b>${esc(d.subject)}</b></div>${d.listing ? '<div><span>Listing</span><b>Attached</b></div>' : ''}</div><div class="card"><p style="white-space:pre-wrap;margin:0">${esc(d.body)}</p></div><div id="terr" class="zf-res"></div><div class="zf-actions"><a class="zf-btn sec" href="#/ticket-details">Back</a><a class="zf-btn ghost" href="#/tickets" data-zf-cancel>Cancel</a><button class="zf-btn" id="tsend">Submit ticket</button></div>`);
  };
  P['ticket-review'].bind = () => {
    const c = document.querySelector('[data-zf-cancel]'); if (c) c.onclick = () => TK.clear();
    const b = document.getElementById('tsend'); if (!b) return;
    b.onclick = async () => { const d = TK.get(); b.disabled = true; try { const r = await api('/tickets', { method: 'POST', body: { category: d.cat, subject: d.subject, body: d.body, listingId: d.listing || null } }); TK.clear(); go('ticket/' + r.ticket_code); } catch (e) { b.disabled = false; const er = document.getElementById('terr'); er.className = 'zf-res bad'; er.textContent = e.message; } };
  };

  // gift card withdrawal: pick a card (store page), then a separate review page, then done
  const GW = SS('zvg'); const gwIdem = () => { const d = GW.get(); if (d.idem) return d.idem; const k = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`; GW.set({ idem: k }); return k; };
  new MutationObserver(() => {
    const b = document.getElementById('gwgo'); if (!b || b.dataset.z21) return; b.dataset.z21 = '1';
    const old = b.onclick; b.textContent = 'Continue to review';
    b.onclick = (e) => { e.preventDefault(); const c = document.querySelector('.gs-card.on'); const q = document.getElementById('gqv'); if (!c) return; GW.clear(); GW.set({ id: c.dataset.id, qty: Number(q ? q.textContent : 1) || 1 }); go('giftwd-review'); void old; };
  }).observe(document.body, { childList: true, subtree: true });
  P['giftwd-review'] = async () => {
    const d = GW.get(); if (!d.id) { go('giftwd'); return ''; }
    const o = await api('/giftwd/options'); const p = (o.products || []).find((x) => x.id === d.id); if (!p) { GW.clear(); go('giftwd'); return ''; }
    const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100; const value = r2(p.value * d.qty); const fee = r2(n(o.fee_flat) + value * n(o.fee_percent) / 100); const total = r2(value + fee); const left = r2(n(o.balance) - total);
    const bad = value < n(o.min) ? `Minimum is ${money(o.min)}` : value > n(o.max) ? `Maximum is ${money(o.max)}` : left < 0 ? 'Your available balance is not enough' : '';
    return wrapp(head('Review gift card order', 'Check the details. The money is taken from your balance when you confirm.') + stepBar(['Choose card', 'Review', 'Done'], 1) + `<div class="zf-kv"><div><span>Gift card</span><b>${esc(p.brand)} ${money(p.value)}</b></div><div><span>Quantity</span><b>${d.qty}</b></div><div><span>Card value</span><b>${money(value)}</b></div><div><span>Processing fee</span><b>${money(fee)}</b></div><div class="total"><span>Deducted from balance</span><b>${money(total)}</b></div><div><span>Balance after</span><b>${money(left)}</b></div></div>${bad ? `<p class="zf-res bad">${esc(bad)}</p>` : '<p class="zf-note"><span>Your code appears under Gift Card Withdrawal once the order is ready. Only you can see it. Never share it.</span></p>'}<div id="gerr" class="zf-res"></div><div class="zf-actions"><a class="zf-btn sec" href="#/giftwd">Back</a><a class="zf-btn ghost" href="#/giftwd" data-zf-cancel>Cancel</a><button class="zf-btn" id="ggo" ${bad ? 'disabled' : ''}>Confirm withdrawal</button></div>`);
  };
  P['giftwd-review'].bind = () => {
    const c = document.querySelector('[data-zf-cancel]'); if (c) c.onclick = () => GW.clear();
    const b = document.getElementById('ggo'); if (!b) return;
    b.onclick = async () => { const d = GW.get(); b.disabled = true; try { await api('/giftwd', { method: 'POST', idem: gwIdem(), body: { productId: d.id, quantity: d.qty } }); GW.clear(); go('giftwd-done'); } catch (e) { b.disabled = false; const er = document.getElementById('gerr'); er.className = 'zf-res bad'; er.textContent = e.message; } };
  };
  P['giftwd-done'] = async () => wrapp(stepBar(['Choose card', 'Review', 'Done'], 3) + `<div class="zf-done">${ic('check', 56)}<h1>Order placed</h1><p>We are preparing your gift card. You will get a notification when it is ready.</p><div class="zf-actions c"><a class="zf-btn" href="#/giftwd">View my gift card orders</a><a class="zf-btn sec" href="#/dashboard">Dashboard</a></div></div>`);

  // ---------- site notice + preferences after login ----------
  async function boot() {
    try { const nt = await api('/notice'); if (nt && !sessionStorage.getItem('zv_notice_' + nt.text)) { const d = document.createElement('div'); d.className = 'z21-notice ' + nt.level; d.innerHTML = `<span>${esc(nt.text)}</span><button type="button" aria-label="Dismiss">Close</button>`; d.querySelector('button').onclick = () => { try { sessionStorage.setItem('zv_notice_' + nt.text, '1'); } catch { /* ignore */ } d.remove(); }; document.body.prepend(d); } } catch { /* optional */ }
  }
  let booted = false;
  window.addEventListener('hashchange', async () => { if (S.user && !booted) { booted = true; boot(); try { const r = await api('/prefs'); PREFS = { ...r.prefs }; localStorage.setItem(PK, JSON.stringify(PREFS)); applyPrefs(); if (PREFS.start && PREFS.start !== 'dashboard' && location.hash === '#/dashboard' && !sessionStorage.getItem('zv_start')) { sessionStorage.setItem('zv_start', '1'); go(PREFS.start); } } catch { /* ignore */ } } });
  setTimeout(() => { if (S.user && !booted) { booted = true; boot(); api('/prefs').then((r) => { PREFS = { ...r.prefs }; try { localStorage.setItem(PK, JSON.stringify(PREFS)); } catch { /* ignore */ } applyPrefs(); }).catch(() => {}); } }, 1500);
})();
