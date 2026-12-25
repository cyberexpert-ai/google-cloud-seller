'use strict';
// Release 1.2 additions (loaded after app-extra.js): giveaways, prizes, leaderboard, profile photo, success/failure animation. No emojis on the website.
(function () {
  const dur = (s) => { s = Math.max(0, s | 0); const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
  const dt = (d) => new Date(d).toLocaleString();

  // ---- success / failure animation overlay ----
  window.flash = (type, text) => {
    const ok = type === 'success';
    const el = document.createElement('div'); el.className = 'flash';
    el.innerHTML = `<div class="flash-card ${ok ? 'ok' : 'bad'}"><svg viewBox="0 0 52 52" width="84" height="84" aria-hidden="true"><circle class="fc" cx="26" cy="26" r="24" fill="none" stroke-width="3"/>${ok ? '<path class="fm" fill="none" stroke-width="4" stroke-linecap="round" d="M14 27l8 8 16-17"/>' : '<path class="fm" fill="none" stroke-width="4" stroke-linecap="round" d="M17 17l18 18M35 17L17 35"/>'}</svg><p>${esc(text || (ok ? 'Done' : 'Something went wrong'))}</p>${ok ? Array.from({ length: 14 }, (_, i) => `<i class="cf" style="--a:${i * 26}deg;--d:${(i % 4) * 0.05}s"></i>`).join('') : ''}</div>`;
    document.body.appendChild(el); setTimeout(() => el.remove(), 1700);
  };

  // ---- giveaways ----
  const pct = (g) => (g.my_progress && g.target ? Math.min(100, Math.round((g.my_progress.score / g.target) * 100)) : 0);
  P.giveaways = async () => {
    const list = await api('/giveaways');
    const card = (g) => `<div class="card gw">${g.image_url ? `<img src="${esc(g.image_url)}" alt="" loading="lazy">` : ''}<div><span class="badge ${g.status === 'active' ? 'approved' : 'pending'}">${esc(g.period)}</span> ${g.status === 'ended' ? badge('ended') : ''}
      <h2>${esc(g.title)}</h2><p>Prize: <b>${esc(g.prize_title)}</b> &middot; ${g.winners_count} winner${g.winners_count > 1 ? 's' : ''}</p><p><small>${esc(g.criteria_label)}${g.criteria === 'leaderboard' ? '' : `: ${g.target}`}${g.status === 'active' ? ` &middot; ends in ${dur(g.seconds_left)}` : ''}</small></p>
      ${g.status === 'active' && g.my_progress ? `<progress value="${pct(g)}" max="100" style="width:100%"></progress><p><small>Your progress: ${g.my_progress.score}${g.criteria === 'leaderboard' ? '' : ` / ${g.target}`}${g.my_progress.rank ? ` &middot; rank ${g.my_progress.rank}` : ''}</small></p>` : ''}
      <a class="btn" href="#/giveaway/${esc(g.code)}">Details</a></div></div>`;
    return `<h1>Giveaways</h1><div class="row"><a class="btn sec" href="#/prizes">My prizes</a><a class="btn sec" href="/winners" target="_blank" rel="noopener">Winners wall</a></div>${list.map(card).join('') || '<div class="card">No giveaways are running right now. Check back soon.</div>'}`;
  };
  P.giveaway = async (code) => {
    const g = await api('/giveaways/' + encodeURIComponent(code));
    const mine = g.my_progress;
    return `<a href="#/giveaways">Back to giveaways</a><div class="card gw">${g.image_url ? `<img src="${esc(g.image_url)}" alt="">` : ''}<div><h1>${esc(g.title)}</h1><p>${esc(g.description || '')}</p>
      <div class="kv"><span>Prize</span><span>${esc(g.prize_title)}</span></div>${g.prize_description ? `<p>${esc(g.prize_description)}</p>` : ''}<div class="kv"><span>How to win</span><span>${esc(g.criteria_label)}${g.criteria === 'leaderboard' ? '' : `: ${g.target}`}</span></div>
      <div class="kv"><span>Winners</span><span>${g.winners_count}</span></div><div class="kv"><span>Period</span><span>${dt(g.starts_at)} to ${dt(g.ends_at)}</span></div>
      ${mine ? `<h2>Your progress</h2><progress value="${g.criteria === 'leaderboard' ? (mine.rank ? 100 : 0) : Math.min(100, Math.round((mine.score / g.target) * 100))}" max="100" style="width:100%"></progress><p>Score ${mine.score}${mine.rank ? ` &middot; rank ${mine.rank}` : ''}</p>` : ''}</div></div>
      ${g.leaderboard.length ? `<h2>Top ${g.leaderboard.length}</h2>${tbl(['Rank', 'Name', 'Score'], g.leaderboard.map((r) => `<tr><td>${r.rank}</td><td>${esc(r.name)}</td><td>${r.score}</td></tr>`))}` : ''}
      ${g.winners.length ? `<h2>Winners</h2>${tbl(['Position', 'Name'], g.winners.map((r) => `<tr><td>${r.position}</td><td>${esc(r.name)}</td></tr>`))}` : ''}`;
  };

  // ---- my prizes ----
  const STATUS = { awaiting_details: 'Waiting for your details', details_submitted: 'Details sent, waiting for review', accepted: 'Accepted', rejected: 'Needs your attention', shipped: 'Sent to you', received: 'Received' };
  P.prizes = async () => {
    const list = await api('/my-prizes');
    window.__prizes = list;
    const open = (p) => ['awaiting_details', 'details_submitted', 'rejected'].includes(p.status);
    return `<h1>My prizes</h1>${list.map((p) => `<div class="card gw">${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : ''}<div><h2>${esc(p.prize_title)}</h2><p>${esc(p.title)}${p.position ? ` &middot; position ${p.position}` : ''}</p><p>${badge(p.status)} ${esc(STATUS[p.status] || '')}</p>
      ${p.reject_reason ? `<p class="err">${esc(p.reject_reason)}</p>` : ''}
      ${open(p) ? `<form class="pz" data-c="${esc(p.code)}">${(p.winner_fields || []).map((f) => `<label>${esc(f.label)}</label>${f.type === 'textarea' ? `<textarea name="${esc(f.key)}" rows="3" maxlength="500">${esc((p.details || {})[f.key] || '')}</textarea>` : `<input name="${esc(f.key)}" type="${f.type === 'email' ? 'email' : 'text'}" maxlength="500" value="${esc((p.details || {})[f.key] || '')}">`}`).join('')}
        ${p.require_photo || p.has_photo ? `<label>Photo ${p.require_photo ? '(required)' : '(optional)'}${p.has_photo ? ' - one is already uploaded; choose another to replace it' : ''}</label><input type="file" name="photo" accept="image/png,image/jpeg,image/webp">${p.has_photo ? `<p><a href="/api/my-prizes/${esc(p.code)}/photo" target="_blank" rel="noopener">View uploaded photo</a></p>` : ''}` : ''}
        <div class="err pe"></div><div class="row"><button>${p.status === 'awaiting_details' ? 'Submit details' : 'Update details'}</button><button type="button" class="danger pdec" data-c="${esc(p.code)}">Decline prize</button></div></form>` : ''}
      ${p.status === 'shipped' ? `<button class="prec" data-c="${esc(p.code)}">I received it</button> <button class="danger pdec" data-c="${esc(p.code)}">Decline prize</button>` : ''}
      ${p.admin_note && !/^\s*User declined/.test(p.admin_note) ? `<p><small>Note from the team: ${esc(p.admin_note)}</small></p>` : ''}</div></div>`).join('') || '<div class="card">You have no prizes yet. Join a giveaway to win one.</div>'}`;
  };
  P.prizes.bind = () => {
    document.querySelectorAll('form.pz').forEach((f) => { f.onsubmit = async (e) => {
      e.preventDefault(); const details = {}; new FormData(f).forEach((v, k) => { if (k !== 'photo') details[k] = v; });
      const fd = new FormData(); fd.append('details', JSON.stringify(details)); const ph = f.querySelector('input[type=file]'); if (ph && ph.files[0]) fd.append('photo', ph.files[0]);
      try { await api('/my-prizes/' + f.dataset.c, { method: 'POST', body: fd }); window.flash('success', 'Details saved'); route(); } catch (x) { f.querySelector('.pe').textContent = x.message; window.flash('error', 'Not saved'); }
    }; });
    document.querySelectorAll('.pdec').forEach((b) => { b.onclick = async () => { const reason = prompt('Why are you declining this prize?'); if (!reason) return; try { await api(`/my-prizes/${b.dataset.c}/decline`, { method: 'POST', body: { reason } }); route(); } catch (x) { alert(x.message); } }; });
    document.querySelectorAll('.prec').forEach((b) => { b.onclick = async () => { try { await api(`/my-prizes/${b.dataset.c}/received`, { method: 'POST' }); window.flash('success', 'Thank you'); route(); } catch (x) { alert(x.message); } }; });
  };

  // ---- leaderboard (overall) ----
  P.leaderboard = async (_a, q) => {
    const period = (q && q.get('period')) || 'week'; const r = await api('/leaderboard?period=' + encodeURIComponent(period));
    const tabs = [['day', 'Today'], ['week', 'This week'], ['month', 'This month'], ['all', 'All time']];
    return `<h1>Leaderboard</h1><div class="row">${tabs.map(([k, l]) => `<a class="btn ${k === r.period ? '' : 'sec'}" href="#/leaderboard?period=${k}">${l}</a>`).join('')}</div>
      <div class="card">${r.mine ? `Your position: <b>#${r.mine.rank}</b> &middot; ${r.mine.listings} approved &middot; ${money(r.mine.earned)}` : 'You are not on the leaderboard for this period yet. Get a listing approved to join.'}</div>
      ${tbl(['Rank', 'Name', 'Approved listings', 'Earned'], r.rows.map((x) => `<tr class="${r.mine && x.rank === r.mine.rank ? 'me' : ''}"><td>${x.rank}</td><td>${esc(x.name)}</td><td>${x.listings}</td><td>${money(x.earned)}</td></tr>`))}`;
  };

  // ---- profile with photo ----
  P.profile = async () => {
    const p = await api('/profile');
    return `<h1>My profile</h1><div class="card prof"><div class="avatar">${p.has_avatar ? `<img src="/api/profile/avatar?t=${Date.now()}" alt="Your photo">` : `<span>${esc((p.full_name || '?')[0].toUpperCase())}</span>`}</div>
      <div><b>${esc(p.full_name)}</b><br><small>${esc(p.email)} ${p.email_verified ? '(verified)' : '(not verified)'}</small><br><small>Member since ${date(p.created_at)} &middot; ${p.listings_approved} of ${p.listings_total} listings approved</small></div></div>
      <form id="pf" class="card"><h2>Photo</h2><input type="file" id="pph" accept="image/png,image/jpeg,image/webp"><div id="perr" class="err"></div><button>Upload photo</button></form>
      <form id="f" class="card"><h2>Details</h2>${field('fullName', 'Full name', 'text', `value="${esc(p.full_name)}" required maxlength=80`)}${field('phone', 'Phone (optional)', 'tel', `value="${esc(p.phone || '')}" maxlength=20`)}<div id="err" class="err"></div><button>Save</button></form>`;
  };
  P.profile.bind = () => {
    $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/profile', { method: 'POST', body: { full_name: val('fullName'), phone: val('phone') } }); S.user.full_name = val('fullName'); window.flash('success', 'Profile saved'); route(); } catch (x) { $('#err').textContent = x.message; } };
    $('#pf').onsubmit = async (e) => { e.preventDefault(); const f = $('#pph').files[0]; if (!f) { $('#perr').textContent = 'Choose a photo'; return; } const fd = new FormData(); fd.append('photo', f); try { await api('/profile/avatar', { method: 'POST', body: fd }); window.flash('success', 'Photo updated'); route(); } catch (x) { $('#perr').textContent = x.message; } };
  };

  // ---- release 1.4: gift card withdrawal + IFSC check ----
  { const fin = MENU.find((g) => g[0] === 'FINANCE'); if (fin && !fin[1].some((m) => m[0] === 'giftwd')) fin[1].splice(2, 0, ['giftwd', 'Gift Card Withdrawal', 'wallet']); }
  const GW_STATUS = { pending: 'Pending', processing: 'Processing', completed: 'Completed', rejected: 'Rejected', refunded: 'Refunded' };
  P.giftwd = async () => {
    const [o, list] = await Promise.all([api('/giftwd/options'), api('/giftwd')]);
    const brands = [...new Set(o.products.map((p) => p.brand))];
    const feeTxt = `${o.fee_flat ? money(o.fee_flat) : ''}${o.fee_flat && o.fee_percent ? ' + ' : ''}${o.fee_percent ? `${o.fee_percent}%` : ''}` || 'none';
    const form = !o.enabled ? '<div class="card"><h2>Gift card withdrawal</h2><p>Gift card withdrawal is not available right now.</p></div>'
      : !o.products.length ? `<div class="card"><h2>Gift card withdrawal</h2><p>No gift cards are available between ${money(o.min)} and ${money(o.max)} at the moment. Please check again later.</p></div>`
      : `<div class="card"><h2>Withdraw as a gift card</h2><p>Available ${money(o.balance)} · Min ${money(o.min)} · Max ${money(o.max)} · Processing fee ${esc(feeTxt)} · Processing: ${o.mode === 'automatic' ? 'automatic' : 'reviewed by our team'}</p>
        <label>Brand</label><select id="gwb">${brands.map((b) => `<option>${esc(b)}</option>`).join('')}</select>
        <label>Gift card</label><select id="gwp"></select>
        <label>Quantity</label><input id="gwq" type="number" min="1" value="1">
        <div id="gwbrk" class="card"></div><div id="err" class="err"></div><button id="gwgo">Confirm withdrawal</button></div>`;
    const hist = tbl(['Order ID', 'Gift card', 'Qty', 'Value', 'Fee', 'Status', 'Date', 'Details'], list.map((w) => `<tr><td><span class="mono">${esc(w.code)}</span></td><td>${esc(w.card_name)}</td><td>${w.quantity}</td><td>${money(w.value)}</td><td>${money(w.fee)}</td><td>${badge(w.status)}${w.rejection_reason ? `<br><small>${esc(w.rejection_reason)}</small>` : ''}</td><td>${date(w.created_at)}</td><td>${w.items ? `<button class="sec gwv" data-c="${esc(w.code)}">View code</button>` : '-'}</td></tr>`));
    P.giftwd._o = o; P.giftwd._list = list;
    return `<h1>Gift Card Withdrawal</h1>${form}<h2>My gift card withdrawals</h2>${hist}`;
  };
  P.giftwd.bind = () => {
    const o = P.giftwd._o; const list = P.giftwd._list;
    document.querySelectorAll('.gwv').forEach((b) => { b.onclick = () => {
      const w = list.find((x) => x.code === b.dataset.c); if (!w || !w.items) return;
      $('#root').insertAdjacentHTML('beforeend', `<div class="modal" id="gwm"><div class="card"><h2>${esc(w.card_name)}</h2><p><small>Only you can see this. Do not share it with anyone.</small></p>${w.items.map((i) => `<div class="kv"><span>Code</span><b class="mono">${esc(i.code)}</b></div>${i.pin ? `<div class="kv"><span>PIN</span><b class="mono">${esc(i.pin)}</b></div>` : ''}`).join('')}<button class="sec" id="gwc">Close</button></div></div>`);
      $('#gwc').onclick = () => $('#gwm').remove();
    }; });
    if (!o.enabled || !o.products.length) return;
    const idem = crypto.randomUUID();
    const prod = () => o.products.find((p) => p.id === val('gwp'));
    const fillProducts = () => { $('#gwp').innerHTML = o.products.filter((p) => p.brand === val('gwb')).map((p) => `<option value="${esc(p.id)}">${esc(p.name)} - ${money(p.value)}</option>`).join(''); calc(); };
    const calc = () => {
      const p = prod(); const q = Math.max(1, parseInt(val('gwq'), 10) || 1); if (!p) return;
      const value = Math.round(p.value * q * 100) / 100; const fee = Math.round((o.fee_flat + value * o.fee_percent / 100) * 100) / 100; const total = Math.round((value + fee) * 100) / 100;
      $('#gwbrk').innerHTML = `<div class="kv"><span>Gift card value</span><span>${money(value)}</span></div><div class="kv"><span>Processing fee</span><span>${money(fee)}</span></div><div class="kv"><b>Deducted from your balance</b><b>${money(total)}</b></div>${value < o.min ? `<p class="err">Minimum is ${money(o.min)}</p>` : value > o.max ? `<p class="err">Maximum is ${money(o.max)}</p>` : total > o.balance ? '<p class="err">Insufficient available balance</p>' : ''}`;
    };
    $('#gwb').onchange = fillProducts; $('#gwp').onchange = calc; $('#gwq').oninput = calc; fillProducts();
    $('#gwgo').onclick = async (e) => {
      e.target.disabled = true; $('#err').textContent = '';
      try { await api('/giftwd', { method: 'POST', idem, body: { productId: val('gwp'), quantity: parseInt(val('gwq'), 10) || 1 } }); if (window.flash) window.flash('success', 'Request submitted'); route(); }
      catch (x) { e.target.disabled = false; if (window.flash) window.flash('error', 'Not submitted'); $('#err').textContent = x.message; }
    };
  };

  { const _pb = P.payout && P.payout.bind;
    if (P.payout) P.payout.bind = async function () {
      if (_pb) await _pb.apply(this, arguments);
      const f = document.getElementById('ifsc'); if (!f || document.getElementById('ifscv')) return;
      f.insertAdjacentHTML('afterend', '<div class="row"><button type="button" class="sec" id="ifscv">Check IFSC</button></div><div id="ifscres"></div>');
      f.addEventListener('input', () => { f.value = f.value.toUpperCase().replace(/\s/g, ''); });
      document.getElementById('ifscv').onclick = async () => {
        const box = document.getElementById('ifscres'); const code = f.value.trim().toUpperCase();
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code)) { box.innerHTML = '<p class="err">Invalid IFSC format. It has 11 characters: 4 letters, 0, then 6 letters or digits.</p>'; return; }
        box.innerHTML = '<p>Checking...</p>';
        try {
          const r = await api('/ifsc/' + encodeURIComponent(code));
          const row = (l, v) => (v ? `<div class="kv"><span>${l}</span><span>${esc(v)}</span></div>` : '');
          box.innerHTML = `<div class="card">${row('Bank', r.bank)}${row('Branch', r.branch)}${row('IFSC', r.ifsc)}${row('Address', r.address)}${row('City', r.city)}${row('District', r.district)}${row('State', r.state)}${row('MICR', r.micr)}</div>`;
          const bn = document.getElementById('bankName'); if (bn && !bn.value && r.bank) bn.value = r.bank;
        } catch (x) { box.innerHTML = `<p class="err">${esc(x.message)}</p>`; }
      };
    };
  }
})();
// ---- release 1.5: user dashboard ----
(function () {
  const ICO = { sell: IC.plus, wallet: IC.wallet, gift: IC.wallet, bulk: IC.list, ref: IC.users, help: IC.help, bell: IC.bell };
  const qa = (h, l, i) => `<a href="#/${h}">${icon(i)}<span>${l}</span></a>`;
  const bars = (arr, cls, fmt) => { const m = Math.max(1, ...arr.map((x) => x.value)); return `<div class="bars ${cls || ''}">${arr.map((x) => `<i style="height:${Math.max(3, Math.round((x.value / m) * 100))}%" data-t="${esc(x.day.slice(5))}: ${fmt ? fmt(x.value) : x.value}"></i>`).join('')}</div><div class="axis"><span>${esc(arr[0].day.slice(5))}</span><span>${esc(arr[arr.length - 1].day.slice(5))}</span></div>`; };
  const donut = (parts) => { const tot = parts.reduce((a, b) => a + b.n, 0); if (!tot) return '<p class="empty">No listings yet.</p>'; let acc = 0; const seg = parts.filter((p) => p.n).map((p) => { const s = acc; acc += (p.n / tot) * 100; return `${p.c} ${s}% ${acc}%`; }).join(','); return `<div class="donut" style="background:conic-gradient(${seg})" data-c="${tot}"></div><div class="legend">${parts.map((p) => `<span><i style="background:${p.c}"></i>${p.l}: <b>${p.n}</b></span>`).join('')}</div>`; };
  P.dashboard = async () => {
    const d = await api('/dashboard2'); const w = d.wallet; const L = d.listings; const hour = new Date().getHours();
    const hi = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    let tgCard = ''; try { tgCard = !S.telegram && !tg && CFG.telegram.seller ? '<div class="card tgcard"><b>Connect Telegram in one tap</b><p>Get notifications and use the bots with this account. No code needed.</p><button id="tgconnect">Connect Telegram</button></div>' : ''; } catch { /* optional */ }
    const steps = [[d.hasPayout, 'Add a payout method', 'payout'], [L.total > 0, 'Submit your first listing', 'sell'], [d.referrals > 0, 'Invite a friend with your referral link', 'referrals'], [Number(w.withdrawn) > 0, 'Make your first withdrawal', 'payout']];
    const done = steps.filter((s) => s[0]).length;
    return `<div class="dh"><div><h1>${hi}, ${esc(((typeof S !== 'undefined' && S.user && S.user.full_name) || '').split(' ')[0] || 'there')}</h1><p>Here is your account at a glance.</p></div><div class="row"><a class="btn sec" href="/api/statement.csv">Download statement</a><a class="btn" href="#/sell">Sell a service</a></div></div>${tgCard}
    <div class="hero-card"><div><small>Available balance</small><div class="big">${money(w.available)}</div><small>${money(w.hold)} on hold · ${money(w.withdrawn)} withdrawn so far</small></div><div class="row"><a class="btn" href="#/payout">Withdraw</a><a class="btn" href="#/giftwd">Gift card</a></div></div>
    <div class="kpis"><div class="kpi"><span>Lifetime earnings</span><b>${money(w.lifetime || w.total_earnings)}</b></div><div class="kpi info"><span>Earned, last 14 days</span><b>${money(d.earned14)}</b></div><div class="kpi warn"><span>Listings in review</span><b>${L.pending + L.under_review}</b><a href="#/listings"></a></div><div class="kpi vio"><span>Approval rate</span><b>${d.approvalRate === null ? '-' : d.approvalRate + '%'}</b></div><div class="kpi info"><span>Referrals</span><b>${d.referrals}</b><a href="#/referrals"></a></div><div class="kpi"><span>Unread notifications</span><b>${d.unread}</b><a href="#/notifications"></a></div></div>
    <div class="qa">${qa('sell', 'Sell', ICO.sell)}${qa('bulk', 'Bulk upload', ICO.bulk)}${qa('payout', 'Withdraw', ICO.wallet)}${qa('giftwd', 'Gift card', ICO.gift)}${qa('referrals', 'Refer and earn', ICO.ref)}${qa('help', 'Help', ICO.help)}</div>
    <div class="dgrid"><div class="dcard"><h3>Earnings, last 14 days</h3>${bars(d.earnings, '', money)}</div><div class="dcard"><h3>Listings by status</h3>${donut([{ l: 'Approved', n: L.approved, c: '#10b981' }, { l: 'Paid', n: L.paid, c: '#3b82f6' }, { l: 'In review', n: L.pending + L.under_review, c: '#f59e0b' }, { l: 'Rejected', n: L.rejected, c: '#ef4444' }])}</div></div>
    <div class="dgrid"><div class="dcard"><h3>Recent listings <a href="#/listings">View all</a></h3>${d.recentListings.length ? `<table class="mini"><tr><th>ID</th><th>Service</th><th>Price</th><th>Status</th></tr>${d.recentListings.map((x) => `<tr><td><span class="mono">${esc(x.listing_code)}</span></td><td>${esc(x.service_name)}</td><td>${money(x.price)}</td><td>${badge(x.status)}</td></tr>`).join('')}</table>` : '<p class="empty">Nothing yet. Your first listing takes about a minute.</p>'}</div>
    <div class="dcard"><h3>Getting started <small>${done}/${steps.length}</small></h3><ul class="steps">${steps.map(([ok, t, h]) => `<li class="${ok ? 'done' : ''}"><span class="tick">${ok ? '&#10003;' : ''}</span>${ok ? esc(t) : `<a href="#/${h}">${esc(t)}</a>`}</li>`).join('')}</ul></div></div>
    <div class="dcard"><h3>Recent withdrawals <a href="#/withdrawals">View all</a></h3>${d.payouts.length ? `<table class="mini"><tr><th>Order ID</th><th>Method</th><th>Amount</th><th>Status</th><th>Date</th></tr>${d.payouts.map((x) => `<tr><td><span class="mono">${esc(x.code)}</span></td><td>${esc(x.method)}</td><td>${money(x.amount)}</td><td>${badge(x.status)}</td><td>${date(x.created_at)}</td></tr>`).join('')}</table>` : '<p class="empty">No withdrawals yet.</p>'}</div>`;
  };
  const _bind = P.dashboard.bind;
  P.dashboard.bind = () => { const b = document.getElementById('tgconnect'); if (b) b.onclick = async () => { try { const r = await api('/auth/telegram/link-url', { method: 'POST' }); window.open(r.url, '_blank', 'noopener'); } catch (e) { alert(e.message); } }; };
  void _bind;
})();
