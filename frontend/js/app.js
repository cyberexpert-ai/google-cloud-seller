/* Google Cloud Sell - shared website logic. No secrets live here; all data comes from /api. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d) => (d ? new Date(d).toLocaleString() : '-');
const badge = (key, label) => `<span class="badge b-${H(key)}">${H(label || key)}</span>`;

async function api(path, { method = 'GET', body, form } = {}) {
  const opt = { method, headers: { 'X-Requested-With': 'gcs' }, credentials: 'same-origin' };
  if (form) opt.body = form;
  else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch('/api' + path, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; e.code = j.code; throw e; }
  return j;
}
function toast(msg, isErr) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg; if (isErr) t.style.background = '#a5271d';
  document.body.appendChild(t); setTimeout(() => t.remove(), 3800);
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };
function modal(html) {
  const m = document.createElement('div');
  m.className = 'modal'; m.innerHTML = `<div class="card">${html}</div>`;
  m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  document.body.appendChild(m);
  return m;
}
// Generic form dialog: returns the entered values, or null if cancelled.
function ask(title, fields, okLabel = 'Confirm') {
  return new Promise((res) => {
    const m = modal(`<h2>${H(title)}</h2>${fields.map((f) => `<label>${H(f.label)}</label>${f.type === 'textarea' ? `<textarea name="${f.name}">${H(f.value || '')}</textarea>` : `<input name="${f.name}" type="${f.type || 'text'}" value="${H(f.value || '')}" ${f.step ? `step="${f.step}"` : ''}>`}`).join('')}<div class="row" style="margin-top:16px"><button class="btn primary" id="ok">${H(okLabel)}</button><button class="btn" id="no">Cancel</button></div>`);
    $('#no', m).onclick = () => { m.remove(); res(null); };
    $('#ok', m).onclick = () => { const o = {}; fields.forEach((f) => { o[f.name] = $(`[name=${f.name}]`, m).value; }); m.remove(); res(o); };
  });
}
function pager(el, total, page, size, go) {
  const pages = Math.max(1, Math.ceil(total / size));
  el.innerHTML = `<div class="row" style="justify-content:space-between;margin-top:10px"><span class="muted">Page ${page} of ${pages} (${total})</span><span class="row"><button class="btn sm" ${page <= 1 ? 'disabled' : ''} data-p="${page - 1}">Previous</button><button class="btn sm" ${page >= pages ? 'disabled' : ''} data-p="${page + 1}">Next</button></span></div>`;
  $$('button[data-p]', el).forEach((b) => (b.onclick = () => go(Number(b.dataset.p))));
}

const ICON = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#1a9b53"/><path d="M10 21a4 4 0 0 1 .6-7.95A5.5 5.5 0 0 1 21.3 12.5 4.3 4.3 0 0 1 21.5 21H10z" fill="#fff"/></svg>';
const NAV_USER = [['dashboard', 'Dashboard'], ['submit', 'Sell'], ['bulk', 'Bulk'], ['listings', 'My Listings'], ['balance', 'Balance'], ['referrals', 'Referrals'], ['help', 'Help'], ['tutorials', 'Tutorials'], ['support', 'Support']];
const NAV_PUBLIC = [['index', 'Home'], ['tutorials', 'Tutorials'], ['login', 'Login'], ['register', 'Register']];

function shell(me, page) {
  const nav = (me ? NAV_USER.concat(me.is_admin ? [['admin', 'Admin']] : []) : NAV_PUBLIC);
  const on = page === 'payout' || page === 'history' ? 'balance' : page;
  document.body.insertAdjacentHTML('afterbegin', `<header class="top"><a class="logo" href="/">${ICON}<span>Google Cloud Sell</span></a><nav class="links">${nav.map(([p, t]) => `<a href="/${p === 'index' ? '' : p + '.html'}" class="${p === on ? 'on' : ''}">${t}</a>`).join('')}</nav><button class="theme" id="theme" title="Toggle theme" aria-label="Toggle theme">&#9680;</button>${me ? '<button class="btn sm" id="logout">Log out</button>' : ''}</header>`);
  $('#theme').onclick = () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; localStorage.setItem('gcs_theme', d); };
  const lo = $('#logout');
  if (lo) lo.onclick = guard(async () => { await api('/auth/logout', { method: 'POST' }); location.href = '/'; });
}

function gateView(root, gate) {
  root.innerHTML = `<div class="card"><h1>Join our channels to continue</h1><p class="muted">You must join all channels below to use the platform.</p>${(gate.channels || []).map((c) => `<div class="row" style="margin:8px 0"><a class="btn grow" target="_blank" rel="noopener" href="${H(c.url)}">${H(c.title)}</a>${c.joined ? badge('approved', 'Joined') : badge('pending', c.error ? 'Could not verify' : 'Not joined')}</div>${c.error ? `<div class="muted">${H(c.error)}</div>` : ''}`).join('')}<button class="btn primary block" id="vf" style="margin-top:12px">Verify Membership</button></div>`;
  $('#vf').onclick = guard(async () => { const s = await api('/channels/verify', { method: 'POST' }); if (s.ok) location.reload(); else { gateView(root, s); toast('Some channels are still missing', true); } });
}

const P = {};
async function boot() {
  const saved = localStorage.getItem('gcs_theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = saved;
  const page = document.body.dataset.page;
  let me = null;
  try { me = await api('/me'); } catch (e) { /* not logged in */ }
  shell(me, page);
  const root = $('#app');
  const def = P[page];
  if (!def) return;
  if (def.auth && !me) { location.href = '/login.html'; return; }
  if (me && me.maintenance && !me.is_admin) { root.innerHTML = '<div class="card"><h1>Under maintenance</h1><p class="muted">Please try again shortly.</p></div>'; return; }
  if (def.auth && me && !me.gate.ok) return gateView(root, me.gate);
  if (def.admin && !me.is_admin) { root.innerHTML = '<div class="card err">Not allowed.</div>'; return; }
  try { await def.run(root, me); } catch (e) { root.innerHTML = `<div class="card err">${H(e.message)}</div>`; }
}

/* ---------- public pages ---------- */
P.index = { run: async (r) => {
  r.innerHTML = `<section class="hero"><h1>Sell your Google Cloud service listings. Get paid by bank or UPI.</h1><p>Submit listings on the website or in Telegram. Both share one account, one wallet and one history.</p><div class="row"><a class="btn primary" href="/login.html">Log in with Telegram</a><a class="btn" href="/tutorials.html">How it works</a></div></section>
  <div class="grid"><div class="tile">Single and bulk listings<small>Screenshot proof, fixed prices shown before you submit</small></div><div class="tile">Wallet and payouts<small>Bank account or UPI withdrawals</small></div><div class="tile">Referrals<small>Earn when invited sellers qualify</small></div><div class="tile">Live status<small>Every review update is sent to Telegram</small></div></div>
  <div class="card" style="margin-top:16px"><b>Security first.</b> We never ask for your Google password, OTP, 2FA keys, recovery codes, API keys or private keys. Never share them with anyone.</div>
  <p class="muted"><a href="/privacy.html">Privacy Policy</a> &middot; <a href="/terms.html">Terms and Conditions</a></p>`;
} };

async function loginPage(r, mode) {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  if (code) {
    r.innerHTML = '<div class="card">Signing you in...</div>';
    try {
      await api('/auth/code', { method: 'POST', body: { code } });
      const next = q.get('next');
      location.replace(next && /^[a-z-]+\.html$/.test(next) ? '/' + next : '/dashboard.html');
    } catch (e) { r.innerHTML = `<div class="card"><p class="err">${H(e.message)}</p><a class="btn" href="/login.html">Back</a></div>`; }
    return;
  }
  const ref = q.get('ref') || '';
  const errs = { verify: 'Telegram login could not be verified.', banned: 'This account has been banned.', closed: 'Registration is currently closed.', failed: 'Login failed. Please try again.' };
  const cfg = await api('/auth/config');
  r.innerHTML = `<div class="card"><h1>${mode === 'register' ? 'Create your account' : 'Log in'}</h1>
  ${q.get('error') ? `<p class="err">${H(errs[q.get('error')] || 'Login failed')}</p>` : ''}
  <p class="muted">Your account is your Telegram account, so the website and the bot always show the same data. ${mode === 'register' ? 'Registering and logging in are the same step.' : ''}</p>
  ${ref ? `<p>Invited with code <b>${H(ref)}</b></p>` : ''}
  <div id="widget" style="margin:16px 0"></div>
  <h2>No widget? Use the bot</h2><ol class="steps"><li>Open <a href="https://t.me/${H(cfg.bot_username)}${ref ? '?start=ref_' + H(ref) : ''}" target="_blank" rel="noopener">@${H(cfg.bot_username)}</a> and tap Start</li><li>Tap <b>Website</b> in the menu</li><li>Open the sign-in link, or paste the code here</li></ol>
  <div class="row"><input id="code" class="grow" inputmode="numeric" placeholder="8-digit code" maxlength="8"><button class="btn primary" id="go">Sign in</button></div></div>`;
  if (cfg.widget_enabled) {
    const s = document.createElement('script');
    s.async = true; s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.dataset.telegramLogin = cfg.bot_username; s.dataset.size = 'large'; s.dataset.requestAccess = 'write';
    s.dataset.authUrl = '/api/auth/telegram-callback' + (ref ? '?ref=' + encodeURIComponent(ref) : '');
    $('#widget').appendChild(s);
  } else $('#widget').innerHTML = '<p class="muted">Telegram login widget is not configured on this server; use the bot code below.</p>';
  $('#go').onclick = guard(async () => { await api('/auth/code', { method: 'POST', body: { code: $('#code').value.trim() } }); location.href = '/dashboard.html'; });
}
P.login = { run: (r) => loginPage(r, 'login') };
P.register = { run: (r) => loginPage(r, 'register') };

/* ---------- user pages ---------- */
P.dashboard = { auth: true, run: async (r, me) => {
  const [{ wallet: w }, { items }, notes] = await Promise.all([api('/wallet'), api('/listings?pageSize=5'), api('/notifications')]);
  r.innerHTML = `<h1>Hello, ${H(me.user.first_name || 'seller')}</h1>
  <div class="grid"><div class="stat"><b>${money(w.available)}</b><span>Available balance</span></div><div class="stat"><b>${money(w.hold)}</b><span>On hold</span></div><div class="stat"><b>${money(w.withdrawn)}</b><span>Withdrawn</span></div><div class="stat"><b>${money(w.lifetime_earnings)}</b><span>Lifetime earnings</span></div></div>
  <h2>Menu</h2><div class="grid"><a class="tile" href="/submit.html">Sell Google Cloud Services<small>Single listing</small></a><a class="tile" href="/bulk.html">Bulk Listing<small>CSV or pasted lines</small></a><a class="tile" href="/listings.html">My Accounts</a><a class="tile" href="/balance.html">Balance</a><a class="tile" href="/referrals.html">My Referrals</a><a class="tile" href="/help.html">Help</a><a class="tile" href="/tutorials.html">Manage<small>Tutorials</small></a><a class="tile" href="${H(me.links.bot)}" target="_blank" rel="noopener">Open Telegram bot</a><a class="tile" href="/support.html">Contact Support</a></div>
  <h2>Recent listings</h2><div class="card tablewrap">${items.length ? `<table><tr><th>ID</th><th>Name</th><th>Status</th><th>Amount</th></tr>${items.map((l) => `<tr><td>${H(l.code)}</td><td>${H(l.project_name)}</td><td>${badge(l.status, l.status_label)}</td><td>${l.payment_amount != null ? money(l.payment_amount) : '-'}</td></tr>`).join('')}</table>` : '<span class="muted">No listings yet.</span>'}</div>
  <h2>Recent notifications</h2><div class="card">${notes.items.slice(0, 5).map((n) => `<div style="margin-bottom:10px"><b>${H(n.title)}</b> <span class="muted">${fdate(n.created_at)}</span><div class="pre muted">${H(n.body)}</div></div>`).join('') || '<span class="muted">Nothing yet.</span>'}</div>`;
} };

P.submit = { auth: true, run: async (r) => {
  const pr = await api('/pricing');
  if (!pr.submissions_open) { r.innerHTML = '<div class="card"><h1>Submissions closed</h1><p class="muted">Please try again later.</p></div>'; return; }
  r.innerHTML = `<h1>Submit a listing</h1><div class="card"><div class="card" style="background:var(--muted)"><b>Never include</b> passwords, OTP codes, 2FA keys, recovery codes, API keys or private keys. Hide them in your screenshot.</div>
  <img class="shot" src="/assets/example-screenshot.png" alt="Example screenshot" style="max-height:220px"><p class="muted">Example: project name, service and creation date must be visible.</p>
  <label>Screenshot (PNG, JPEG or WEBP, max 5 MB)</label><input type="file" id="file" accept="image/png,image/jpeg,image/webp">
  <label>Project name</label><input id="name" maxlength="120"><label>Service type</label><select id="cat">${pr.categories.map((c) => `<option>${H(c)}</option>`).join('')}</select>
  <label>Creation date (YYYY-MM-DD) - max age ${pr.max_listing_age_days} day(s)</label><input id="date" type="date">
  <label>Description</label><textarea id="desc" maxlength="1000"></textarea><label>Service details</label><textarea id="details" maxlength="2000"></textarea>
  <p id="quote" class="muted"></p><button class="btn primary block" id="prev">Preview</button></div>`;
  $('#date').max = new Date().toISOString().slice(0, 10);
  const quote = async () => {
    const q = $('#quote'); q.className = 'muted'; if (!$('#date').value) { q.textContent = ''; return null; }
    try { const x = await api('/listings/quote', { method: 'POST', body: { category: $('#cat').value, creation_date: $('#date').value } }); q.innerHTML = `Age: ${x.age_days} day(s). Calculated payment: <b>${x.configured ? money(x.amount) : 'set by admin'}</b>`; return x; }
    catch (e) { q.className = 'err'; q.textContent = e.message; return null; }
  };
  $('#cat').onchange = quote; $('#date').onchange = quote;
  $('#prev').onclick = guard(async () => {
    const f = $('#file').files[0]; if (!f) throw new Error('Upload a screenshot first');
    const q = await quote(); if (!q) throw new Error('Fix the date/service type first');
    const m = modal(`<h2>Review your submission</h2><p><b>${H($('#name').value)}</b> (${H($('#cat').value)})<br>Created ${H($('#date').value)} - ${q.age_days} day(s) old</p><p class="pre">${H($('#desc').value)}</p><p class="pre muted">${H($('#details').value)}</p><p><b>Calculated payment: ${q.configured ? money(q.amount) : 'set by admin'}</b></p><div class="row"><button class="btn primary" id="cf">Confirm Submission</button><button class="btn" id="ed">Edit Details</button></div>`);
    $('#ed', m).onclick = () => m.remove();
    $('#cf', m).onclick = guard(async () => {
      $('#cf', m).disabled = true;
      try {
        const fd = new FormData(); fd.append('file', f);
        const up = await api('/uploads', { method: 'POST', form: fd });
        const x = await api('/listings', { method: 'POST', body: { project_name: $('#name').value, category: $('#cat').value, creation_date: $('#date').value, description: $('#desc').value, details: $('#details').value, attachment_id: up.id } });
        m.remove(); r.innerHTML = `<div class="card"><h1>Submission received</h1><p>Listing ID: <b>${H(x.listing.code)}</b><br>Status: ${badge(x.listing.status, x.listing.status_label)}</p><p class="muted">You will be notified on Telegram for every update.</p><a class="btn primary" href="/listings.html">My Listings</a> <a class="btn" href="/submit.html">Submit another</a></div>`;
      } catch (e) { $('#cf', m).disabled = false; throw e; }
    });
  });
} };

P.bulk = { auth: true, run: async (r) => {
  const pr = await api('/pricing');
  r.innerHTML = `<h1>Bulk submission</h1><div class="card"><p>Upload a CSV or paste lines in this format (max ${pr.max_bulk_rows} rows, services no older than ${pr.max_listing_age_days} day(s)):</p><pre class="card pre" style="background:var(--muted)">Project Name, Service Type, Creation Date, Description
demo-analytics-01, BigQuery, ${new Date().toISOString().slice(0, 10)}, New project with a dataset</pre><p class="muted">Service types: ${pr.categories.map(H).join(', ')}. Never include passwords, OTP, 2FA, recovery codes or keys.</p>
  <label>CSV file</label><input type="file" id="f" accept=".csv,.txt,text/csv,text/plain"><label>Or paste text</label><textarea id="t" style="min-height:160px"></textarea><button class="btn primary block" id="go" style="margin-top:12px">Submit</button><div id="res"></div></div>`;
  $('#go').onclick = guard(async () => {
    const fd = new FormData(); const f = $('#f').files[0];
    if (f) fd.append('file', f); else fd.append('text', $('#t').value);
    const x = await api('/listings/bulk', { method: 'POST', form: fd });
    $('#res').innerHTML = `<h2>Result</h2><div class="grid"><div class="stat"><b>${x.total}</b><span>Total submitted</span></div><div class="stat"><b>${x.valid}</b><span>Valid</span></div><div class="stat"><b>${x.invalid}</b><span>Invalid</span></div><div class="stat"><b>${x.duplicates}</b><span>Duplicates</span></div></div>${x.created.length ? `<p>Listing IDs: ${x.created.map(H).join(', ')}</p>` : ''}${x.errors.length ? `<div class="tablewrap"><table><tr><th>Line</th><th>Project</th><th>Problem</th></tr>${x.errors.map((e) => `<tr><td>${e.line}</td><td>${H(e.project_name)}</td><td>${H(e.reason)}</td></tr>`).join('')}</table></div>` : ''}`;
  });
} };

P.listings = { auth: true, run: async (r) => {
  const st = { status: 'all', q: '', page: 1 };
  r.innerHTML = `<h1>My Accounts</h1><div class="tabs">${['all', 'pending', 'approved', 'rejected', 'paid'].map((s) => `<button class="btn sm ${s === 'all' ? 'on' : ''}" data-s="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div><div class="row"><input id="q" class="grow" placeholder="Search by ID or name"><a class="btn sm" href="/api/export/listings.csv">Export CSV</a></div><div class="card tablewrap" id="list" style="margin-top:12px"></div><div id="pg"></div>`;
  const load = guard(async () => {
    const d = await api(`/listings?status=${st.status}&q=${encodeURIComponent(st.q)}&page=${st.page}&pageSize=10`);
    $('#list').innerHTML = d.items.length ? `<table><tr><th>ID</th><th>Service</th><th>Date</th><th>Type</th><th>Status</th><th>Amount</th><th></th></tr>${d.items.map((l) => `<tr><td>${H(l.code)}</td><td>${H(l.project_name)}<div class="muted">${H(l.category)}</div></td><td>${fdate(l.created_at).split(',')[0]}</td><td>${l.type}</td><td>${badge(l.status, l.status_label)}</td><td>${l.payment_amount != null ? money(l.payment_amount) : '-'}</td><td><button class="btn sm" data-id="${l.id}">Open</button></td></tr>`).join('')}</table>` : '<span class="muted">No listings found.</span>';
    pager($('#pg'), d.total, st.page, 10, (p) => { st.page = p; load(); });
    $$('#list button[data-id]').forEach((b) => (b.onclick = guard(async () => {
      const x = await api('/listings/' + b.dataset.id); const l = x.listing;
      modal(`<h2>${H(l.code)}</h2><p>${badge(l.status, l.status_label)}</p><table><tr><td>Service</td><td>${H(l.project_name)} (${H(l.category)})</td></tr><tr><td>Submitted</td><td>${fdate(l.created_at)}</td></tr><tr><td>Created</td><td>${H(l.creation_date).slice(0, 10)} (${l.age_days}d)</td></tr><tr><td>Type</td><td>${l.type}</td></tr><tr><td>Admin decision</td><td>${H(l.decision || 'Awaiting review')}</td></tr><tr><td>Payment amount</td><td>${l.payment_amount != null ? money(l.payment_amount) : 'Not set yet'}</td></tr>${l.rejection_reason ? `<tr><td>Rejection reason</td><td class="err">${H(l.rejection_reason)}</td></tr>` : ''}${l.info_request ? `<tr><td>Information requested</td><td>${H(l.info_request)}</td></tr>` : ''}<tr><td>Payment date</td><td>${l.paid_at ? fdate(l.paid_at) : '-'}</td></tr></table>${x.attachments[0] ? `<img class="shot" src="/api/attachments/${x.attachments[0].id}" alt="Screenshot">` : ''}<h2>History</h2>${x.history.map((h) => `<div>${H(h.status)} <span class="muted">${fdate(h.at)}</span></div>`).join('')}`);
    })));
  });
  $$('.tabs button').forEach((b) => (b.onclick = () => { $$('.tabs button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); st.status = b.dataset.s; st.page = 1; load(); }));
  let t; $('#q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; st.page = 1; load(); }, 300); };
  load();
} };

P.balance = { auth: true, run: async (r) => {
  const { wallet: w, rules } = await api('/wallet');
  r.innerHTML = `<h1>Balance</h1><div class="grid"><div class="stat"><b>${money(w.total_earnings)}</b><span>Total earnings</span></div><div class="stat"><b>${money(w.available)}</b><span>Available balance</span></div><div class="stat"><b>${money(w.hold)}</b><span>Hold balance</span></div><div class="stat"><b>${money(w.withdrawn)}</b><span>Withdrawn balance</span></div><div class="stat"><b>${money(w.pending_withdrawals)}</b><span>Pending withdrawals</span></div><div class="stat"><b>${money(w.lifetime_earnings)}</b><span>Lifetime earnings</span></div></div>
  <div class="row" style="margin-top:16px"><a class="btn primary" href="/payout.html">Payout</a><a class="btn" href="/history.html">Balance History</a></div><p class="muted">Minimum ${money(rules.min_withdrawal)}, maximum ${money(rules.max_withdrawal)}. Processing time: ${H(rules.processing_time)}.</p>`;
} };

P.payout = { auth: true, run: async (r) => {
  const [{ rules, wallet: w }, pm] = await Promise.all([api('/wallet'), api('/payout-methods')]);
  const wds = await api('/withdrawals');
  r.innerHTML = `<h1>Payout</h1><div class="card"><p>Available: <b>${money(w.available)}</b> &middot; Min ${money(rules.min_withdrawal)} &middot; Max ${money(rules.max_withdrawal)} &middot; Fee ${money(rules.fee_flat)}${Number(rules.fee_percent) ? ' + ' + rules.fee_percent + '%' : ''} &middot; ${H(rules.processing_time)}</p>
  <label>Payout method</label><select id="pm">${pm.items.map((m) => `<option value="${m.id}">${H(m.mask)} (${H(m.holder_name)})</option>`).join('')}<option value="bank">+ New bank account</option><option value="upi">+ New UPI</option></select>
  <div id="newm"></div><label>Amount</label><input id="amt" type="number" min="1" step="0.01"><p id="fee" class="muted"></p><button class="btn primary block" id="go">Request Withdrawal</button></div>
  <h2>Your withdrawals</h2><div class="card tablewrap">${wds.items.length ? `<table><tr><th>Date</th><th>Amount</th><th>You receive</th><th>To</th><th>Status</th><th>Note</th></tr>${wds.items.map((x) => `<tr><td>${fdate(x.created_at)}</td><td>${money(x.amount)}</td><td>${money(x.net_amount)}</td><td>${H(x.details_mask)}</td><td>${badge(x.status, x.status_label)}</td><td>${H(x.rejection_reason || x.payment_reference || '')}</td></tr>`).join('')}</table>` : '<span class="muted">None yet.</span>'}</div>`;
  const form = () => {
    const v = $('#pm').value;
    $('#newm').innerHTML = v === 'bank' ? '<label>Account holder name</label><input id="f_holder_name"><label>Bank name</label><input id="f_bank_name"><label>Account number</label><input id="f_account_number" inputmode="numeric" autocomplete="off"><label>IFSC code</label><input id="f_ifsc" style="text-transform:uppercase">' : v === 'upi' ? '<label>UPI ID</label><input id="f_upi_id" autocomplete="off"><label>Account holder name</label><input id="f_holder_name">' : '';
  };
  $('#pm').onchange = form; form();
  $('#amt').oninput = () => { const a = Number($('#amt').value) || 0; const fee = Number(rules.fee_flat) + (a * Number(rules.fee_percent)) / 100; $('#fee').textContent = a ? `Fee ${money(fee)} - you receive ${money(a - fee)}` : ''; };
  $('#go').onclick = guard(async () => {
    let id = $('#pm').value;
    if (id === 'bank' || id === 'upi') {
      const body = { method: id }; $$('#newm input').forEach((i) => { body[i.id.slice(2)] = i.value; });
      id = (await api('/payout-methods', { method: 'POST', body })).method.id;
    }
    const x = await api('/withdrawals', { method: 'POST', body: { payout_method_id: id, amount: $('#amt').value } });
    toast(`Request submitted. You will receive ${money(x.withdrawal.net_amount)}`); setTimeout(() => location.reload(), 900);
  });
} };

P.history = { auth: true, run: async (r) => {
  r.innerHTML = '<h1>Balance History</h1><div class="row"><a class="btn sm" href="/api/export/payments.csv">Export CSV</a></div><div class="card tablewrap" id="t" style="margin-top:12px"></div><div id="pg"></div>';
  const load = guard(async (page = 1) => {
    const d = await api(`/transactions?page=${page}&pageSize=15`);
    $('#t').innerHTML = d.items.length ? `<table><tr><th>Transaction ID</th><th>Type</th><th>Amount</th><th>Date</th><th>Description</th><th>Status</th></tr>${d.items.map((t) => `<tr><td>${H(t.txn_code)}</td><td>${H(t.type_label)}</td><td>${t.direction === 'credit' ? '+' : '-'}${money(t.amount)}</td><td>${fdate(t.created_at)}</td><td>${H(t.description)}</td><td>${badge(t.status, t.status_label)}</td></tr>`).join('')}</table>` : '<span class="muted">No transactions yet.</span>';
    pager($('#pg'), d.total, page, 15, load);
  });
  load();
} };

P.referrals = { auth: true, run: async (r) => {
  const s = await api('/referrals');
  r.innerHTML = `<h1>My Referrals</h1><div class="card"><div class="stat" style="margin-bottom:10px"><span>Referral code</span><b>${H(s.code)}</b></div><label>Invite link (website)</label><input readonly value="${H(s.web_link || '')}"><label>Invite link (Telegram)</label><input readonly value="${H(s.bot_link)}"><p class="muted">Reward ${money(s.reward_per_referral)} per referral once the invited user has ${s.required_listings} approved listing(s).</p></div>
  <div class="grid"><div class="stat"><b>${s.total_referrals}</b><span>Total referrals</span></div><div class="stat"><b>${s.qualified_referrals}</b><span>Qualified</span></div><div class="stat"><b>${money(s.pending_rewards)}</b><span>Pending rewards</span></div><div class="stat"><b>${money(s.paid_rewards)}</b><span>Paid rewards</span></div></div>
  <h2>Leaderboard</h2><div class="card">${s.leaderboard.map((l) => `<div>${l.rank}. ${H(l.name)} - ${l.qualified} qualified</div>`).join('') || '<span class="muted">No qualified referrals yet.</span>'}</div>`;
  $$('input[readonly]').forEach((i) => (i.onclick = () => i.select()));
} };

P.help = { auth: true, run: async (r, me) => {
  const p = me.user.notify_prefs || {};
  r.innerHTML = `<h1>Help</h1><div class="card"><h2>FAQ</h2><p><b>Do you need my Google password?</b><br>No. Never share passwords, OTP codes, 2FA keys, recovery codes or API keys with anyone.</p><p><b>Which services are eligible?</b><br>Services within the allowed age limit shown on the submit page.</p><p><b>When do I get paid?</b><br>Approved earnings stay on hold until payment is completed, then move to your available balance for withdrawal.</p><p><b>My listing was rejected</b><br>The reason is in your notification. Submit a corrected listing if eligible.</p><a class="btn" href="/tutorials.html">Tutorials</a> <a class="btn" href="/support.html">Contact Support</a></div>
  <div class="card"><h2>My profile</h2><p>Name: ${H(me.user.first_name || '-')}<br>Username: ${me.user.username ? '@' + H(me.user.username) : '-'}<br>Telegram ID: ${me.user.telegram_id}<br>Member since: ${fdate(me.user.created_at)}</p></div>
  <div class="card"><h2>Notification preferences</h2>${[['status', 'Listing and payment updates'], ['referrals', 'Referral updates'], ['announcements', 'Announcements']].map(([k, t]) => `<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" style="width:auto" data-k="${k}" ${p[k] === false ? '' : 'checked'}> ${t}</label>`).join('')}<button class="btn" id="sv" style="margin-top:10px">Save</button></div>
  <div class="card"><h2>Feedback</h2><label>Rating (optional)</label><select id="rt"><option value="">-</option>${[5, 4, 3, 2, 1].map((n) => `<option>${n}</option>`).join('')}</select><label>Message</label><textarea id="fb"></textarea><button class="btn primary" id="fs" style="margin-top:10px">Send feedback</button></div>
  <div class="card"><h2>Recent activity</h2><div id="act" class="muted">Loading...</div></div>`;
  $('#sv').onclick = guard(async () => { const b = {}; $$('input[data-k]').forEach((i) => { b[i.dataset.k] = i.checked; }); await api('/profile/notifications', { method: 'PUT', body: b }); toast('Saved'); });
  $('#fs').onclick = guard(async () => { await api('/feedback', { method: 'POST', body: { message: $('#fb').value, rating: $('#rt').value } }); $('#fb').value = ''; toast('Thank you for your feedback'); });
  api('/activity').then((a) => { $('#act').innerHTML = a.items.map((x) => `<div>${fdate(x.created_at)} - ${H(x.action.replace(/_/g, ' '))}</div>`).join('') || 'No activity yet.'; });
} };

function embed(url) {
  if (!url) return '';
  const y = url.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{11})/);
  if (y) return `<iframe class="video" src="https://www.youtube.com/embed/${y[1]}" allowfullscreen loading="lazy"></iframe>`;
  return `<a class="btn" href="${H(url)}" target="_blank" rel="noopener">Watch video tutorial</a>`;
}
P.tutorials = { run: async (r, me) => {
  if (!me) { r.innerHTML = '<div class="card"><h1>Tutorials</h1><p>Please <a href="/login.html">log in</a> to read the seller guides.</p></div>'; return; }
  const { items } = await api('/tutorials');
  r.innerHTML = `<h1>Tutorials</h1><div class="tabs">${items.map((t, i) => `<button class="btn sm ${i ? '' : 'on'}" data-s="${H(t.slug)}">${H(t.title)}</button>`).join('')}</div><div class="card" id="tut"></div>`;
  const open = guard(async (slug) => {
    const { tutorial: t } = await api('/tutorials/' + slug);
    $('#tut').innerHTML = `<h2>${H(t.title)}</h2><p class="muted">${H(t.description)}</p>${embed(t.video_url)}${(t.image_urls || []).map((u) => `<img class="shot" src="${H(u)}" alt="" style="margin:8px 0">`).join('')}<div class="pre">${H(t.instructions)}</div><p><a class="btn" href="${H(me.links.support)}" target="_blank" rel="noopener">Support: @${H(me.links.support_username)}</a></p>`;
  });
  $$('.tabs button').forEach((b) => (b.onclick = () => { $$('.tabs button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); open(b.dataset.s); }));
  if (items[0]) open(items[0].slug);
} };

P.support = { auth: true, run: async (r, me) => {
  r.innerHTML = `<h1>Support</h1><div class="card"><p>Support bot: <a href="${H(me.links.support)}" target="_blank" rel="noopener">@${H(me.links.support_username)}</a>. Never send passwords, OTP/2FA codes or keys.</p><label>Subject</label><input id="sj" maxlength="120"><label>Message</label><textarea id="ms"></textarea><button class="btn primary" id="go" style="margin-top:10px">Create ticket</button></div><h2>My tickets</h2><div class="card" id="tk"></div>`;
  const load = guard(async () => {
    const { items } = await api('/support/tickets');
    $('#tk').innerHTML = items.length ? `<table><tr><th>#</th><th>Subject</th><th>Status</th><th></th></tr>${items.map((t) => `<tr><td>${t.ticket_no}</td><td>${H(t.subject)}</td><td>${badge(t.status === 'closed' ? 'rejected' : t.status === 'answered' ? 'approved' : 'pending', t.status)}</td><td><button class="btn sm" data-id="${t.id}">Open</button></td></tr>`).join('')}</table>` : '<span class="muted">No tickets.</span>';
    $$('#tk button[data-id]').forEach((b) => (b.onclick = guard(async () => {
      const { ticket: t } = await api('/support/tickets/' + b.dataset.id);
      const m = modal(`<h2>#${t.ticket_no} ${H(t.subject)}</h2>${t.messages.map((x) => `<div class="card" style="background:${x.sender === 'admin' ? 'var(--muted)' : 'var(--surface)'}"><b>${x.sender === 'admin' ? 'Support' : 'You'}</b> <span class="muted">${fdate(x.created_at)}</span><div class="pre">${H(x.body)}</div></div>`).join('')}${t.status !== 'closed' ? '<textarea id="rp" placeholder="Reply"></textarea><button class="btn primary" id="rs" style="margin-top:8px">Send</button>' : '<p class="muted">Closed</p>'}`);
      const rs = $('#rs', m); if (rs) rs.onclick = guard(async () => { await api(`/support/tickets/${t.id}/messages`, { method: 'POST', body: { message: $('#rp', m).value } }); m.remove(); toast('Sent'); load(); });
    })));
  });
  $('#go').onclick = guard(async () => { await api('/support/tickets', { method: 'POST', body: { subject: $('#sj').value, message: $('#ms').value } }); $('#sj').value = ''; $('#ms').value = ''; toast('Ticket created'); load(); });
  load();
} };

P.privacy = { run: () => {} };
P.terms = { run: () => {} };
document.addEventListener('DOMContentLoaded', boot);
