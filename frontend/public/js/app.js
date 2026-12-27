'use strict';
// ZOVO Seller web app + Telegram Mini App (same code). Hash-router SPA, no secrets in this file.
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { user: null, csrf: null, telegram: null };
const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData ? window.Telegram.WebApp : null;

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (S.csrf) o.headers['X-CSRF-Token'] = S.csrf;
  if (opts.body instanceof FormData) o.body = opts.body;
  else if (opts.body) { o.headers['content-type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
  if (opts.idem) o.headers['Idempotency-Key'] = opts.idem;
  const r = await fetch('/api' + path, o);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; e.data = j; throw e; }
  return j;
}
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const date = (d) => (d ? new Date(d).toLocaleDateString() : '-');
const badge = (s) => `<span class="badge ${esc(s)}">${esc(String(s).replace('_', ' '))}</span>`;
const icon = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = { home: '<path d="M3 11l9-8 9 8v10H3z"/>', plus: '<path d="M12 5v14M5 12h14"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', wallet: '<rect x="2" y="6" width="20" height="14" rx="3"/><path d="M16 13h2"/>', users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/>', help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 116 0c0 2-3 2-3 4M12 17h.01"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>', bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M10 21h4"/>' };

const MENU = [
  ['MAIN', [['dashboard', 'Dashboard', 'home'], ['sell', 'Sell Services', 'plus'], ['listings', 'My Listings', 'list'], ['bulk', 'Bulk Submission', 'list']]],
  ['FINANCE', [['wallet', 'Wallet', 'wallet'], ['payout', 'Payout', 'wallet'], ['transactions', 'Transaction History', 'list'], ['withdrawals', 'Withdrawal History', 'list']]],
  ['COMMUNITY', [['referrals', 'Referrals', 'users'], ['leaderboard', 'Referral Leaderboard', 'users'], ['announcements', 'Announcements', 'bell']]],
  ['SUPPORT', [['tickets', 'My Support Tickets', 'help'], ['ticket-new', 'Create Support Ticket', 'plus'], ['notifications', 'Notifications', 'bell'], ['help', 'Help Center', 'help'], ['tutorials', 'Tutorials', 'help']]],
  ['ACCOUNT', [['profile', 'My Profile', 'user'], ['security', 'Security Settings', 'user'], ['notif-settings', 'Notification Settings', 'bell'], ['telegram', 'Connected Telegram Account', 'user'], ['logout', 'Logout', 'user']]],
];

const PUBLIC = new Set(['home', 'login', 'register', 'forgot', 'reset', 'privacy', 'terms']);
function parseHash() { const h = location.hash.replace(/^#\/?/, ''); const [p, q] = h.split('?'); const [page, ...rest] = (p || 'home').split('/'); return { page: page || 'home', arg: rest.join('/'), q: new URLSearchParams(q || '') }; }

function shell(active, html) {
  return `<div class="app"><nav class="side" id="side"><div class="brand"><img src="/assets/logo.svg" width="26" alt="">ZOVO Seller</div>
  ${MENU.map(([g, items]) => `<div class="grp">${g}</div>${items.map(([k, l, ic]) => `<a href="#/${k}" class="${k === active ? 'on' : ''}">${icon(IC[ic])}${l}</a>`).join('')}`).join('')}</nav>
  <div class="main"><div class="top"><button class="burger" id="burger" aria-label="Menu">${icon('<path d="M3 6h18M3 12h18M3 18h18"/>')}</button><b>${esc(S.user.full_name)}</b><span style="position:relative;flex:1;max-width:320px;margin:0 12px"><input id="gs" placeholder="Search listings, tickets, transactions" style="margin:0"><div id="gsr" class="card" style="display:none;position:absolute;left:0;right:0;top:46px;z-index:30"></div></span>
  <button class="sec" id="theme">Theme</button></div><div class="content" id="view">${html}</div></div></div>
  <div class="bottom"><a href="#/dashboard">${icon(IC.home)}<br>Home</a><a href="#/sell">${icon(IC.plus)}<br>Sell</a><a href="#/listings">${icon(IC.list)}<br>Listings</a><a href="#/wallet">${icon(IC.wallet)}<br>Wallet</a><a href="#/tickets">${icon(IC.help)}<br>Support</a></div>`;
}
function bindShell() {
  const b = $('#burger'); if (b) b.onclick = () => $('#side').classList.toggle('open');
  document.querySelectorAll('.side a').forEach((a) => a.addEventListener('click', () => $('#side').classList.remove('open')));
  const gs = $('#gs'); if (gs) gs.onkeydown = async (e) => { if (e.key !== 'Enter') return; const q = gs.value.trim(); const box = $('#gsr'); if (q.length < 2) { box.style.display = 'none'; return; } try { const r = await api('/search?q=' + encodeURIComponent(q)); box.innerHTML = [...r.listings.map((x) => `<div><a href="#/listing/${x.id}">${esc(x.listing_code)}</a> ${esc(x.service_name)} ${badge(x.status)}</div>`), ...r.tickets.map((x) => `<div><a href="#/ticket/${esc(x.ticket_code)}">${esc(x.ticket_code)}</a> ${esc(x.subject)}</div>`), ...r.transactions.map((x) => `<div>${esc(x.txn_code)} ${esc(x.type)} ${money(x.amount)}</div>`)].join('') || 'No results'; box.style.display = 'block'; box.onclick = () => { box.style.display = 'none'; }; } catch (err) { /* ignore */ } };
  const t = $('#theme'); if (t) t.onclick = () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; try { localStorage.setItem('theme', d); } catch {} };
}
function authPage(title, body) { return `<div class="auth"><div class="card"><div class="brand"><img src="/assets/logo.svg" width="26" alt="">ZOVO Seller</div><h1>${title}</h1>${body}</div></div>`; }
const field = (id, label, type = 'text', extra = '') => `<label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" ${extra}>`;
const val = (id) => $('#' + id).value;
function showErr(e) { const el = $('#err'); if (el) el.textContent = e.message; else alert(e.message); }

const R = {};
R.home = () => `<div class="auth" style="max-width:640px"><div class="card"><div class="brand"><img src="/assets/logo.svg" width="26" alt="">ZOVO Seller</div><h1>Sell authorised cloud services, get paid.</h1><p>Submit a screenshot and your details for services you are authorised to offer, see your price instantly, and withdraw to bank or UPI.</p><div class="row"><a class="btn" href="#/register">Create account</a><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="#/login">Login</a></div><p><a href="#/privacy">Privacy</a> · <a href="#/terms">Terms</a></p></div></div>`;
R.login = () => authPage('Login', `<form id="f">${field('email', 'Email', 'email', 'required autocomplete="email"')}${field('password', 'Password', 'password', 'required autocomplete="current-password"')}<div id="err" class="err"></div><button>Login</button></form><p><a href="#/forgot">Forgot password?</a> · <a href="#/register">Register</a></p>`);
R.register = (a, q) => authPage('Create account', `<form id="f">${field('fullName', 'Full name', 'text', 'required')}${field('email', 'Email', 'email', 'required')}${field('password', 'Password', 'password', 'required minlength=8')}${field('confirmPassword', 'Confirm password', 'password', 'required')}${field('ref', 'Referral code (optional)', 'text', `value="${esc(q.get('ref') || '')}"`)}<div id="err" class="err"></div><button>Register</button></form><p><a href="#/login">Already registered?</a></p>`);
R.forgot = () => authPage('Forgot password', `<form id="f">${field('email', 'Email', 'email', 'required')}<div id="err" class="err"></div><button>Send reset link</button></form>`);
R.reset = (a, q) => authPage('Reset password', `<form id="f"><input type="hidden" id="token" value="${esc(q.get('token') || '')}">${field('password', 'New password', 'password', 'required')}${field('confirmPassword', 'Confirm', 'password', 'required')}<div id="err" class="err"></div><button>Reset</button></form>`);
R.privacy = () => authPage('Privacy Policy', '<p>ZOVO Seller stores your name, email, hashed password, payout details (encrypted), listings and support history to run the service. We never ask for or store account passwords, OTPs or authentication keys. Contact support to request data deletion.</p><a href="#/home">Back</a>');
R.terms = () => authPage('Terms and Conditions', '<p>You may only submit services you are authorised to offer. Never share passwords, OTPs or keys of any account. Fraudulent or duplicate submissions lead to suspension. Prices are set by ZOVO Seller rules shown before submission.</p><a href="#/home">Back</a>');

const H = {}; // handlers bound after render
H.login = () => $('#f').onsubmit = async (e) => { e.preventDefault(); try { const r = await api('/auth/login', { method: 'POST', body: { email: val('email'), password: val('password') } }); S.csrf = r.csrf; await boot(); location.hash = '#/dashboard'; } catch (x) { showErr(x); } };
H.register = () => $('#f').onsubmit = async (e) => { e.preventDefault(); try { const r = await api('/auth/register', { method: 'POST', body: { fullName: val('fullName'), email: val('email'), password: val('password'), confirmPassword: val('confirmPassword'), ref: val('ref') } }); S.csrf = r.csrf; await boot(); location.hash = '#/dashboard'; } catch (x) { showErr(x); } };
H.forgot = () => $('#f').onsubmit = async (e) => { e.preventDefault(); await api('/auth/forgot', { method: 'POST', body: { email: val('email') } }).catch(() => {}); $('#err').className = 'ok'; $('#err').textContent = 'If that email exists, a reset link was sent.'; };
H.reset = () => $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/auth/reset', { method: 'POST', body: { token: val('token'), password: val('password'), confirmPassword: val('confirmPassword') } }); location.hash = '#/login'; } catch (x) { showErr(x); } };

const P = {}; // authenticated pages: async fn returns html; optional P[name].bind
P.dashboard = async () => {
  const [d, banners, ann, pc, recent] = await Promise.all([api('/dashboard'), api('/banners'), api('/announcements'), api('/profile-completion'), api('/listings?pageSize=5')]);
  const st = (l, v) => `<div class="card stat"><b>${v}</b><span>${l}</span></div>`;
  return `<h1>Dashboard</h1>${!S.user.email_verified ? '<div class="card">Please verify your email (check your inbox).</div>' : ''}
  ${banners.map((b) => `<div class="card" style="border-color:var(--g)"><b>${esc(b.title)}</b> ${esc(b.body || '')} ${b.link_url ? `<a target="_blank" rel="noopener" href="${esc(b.link_url)}">Open</a>` : ''}</div>`).join('')}
  <div class="grid">${st('Total listings', d.listings.total)}${st('Pending', d.listings.pending)}${st('Approved', d.listings.approved)}${st('Rejected', d.listings.rejected)}${st('Total earnings', money(d.wallet.total_earnings))}${st('Available', money(d.wallet.available))}${st('On hold', money(d.wallet.hold))}${st('Referrals', d.referrals.total)}</div>
  <div class="card"><h2>Quick actions</h2><div class="row"><a class="btn" href="#/sell">Sell a service</a><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="#/bulk">Bulk submit</a><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="#/payout">Withdraw</a><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="#/ticket-new">Get help</a></div></div>
  <div class="card"><h2>Wallet overview</h2><p>Available ${money(d.wallet.available)} · On hold ${money(d.wallet.hold)} · Withdrawn ${money(d.wallet.withdrawn)} · Pending withdrawals ${money(d.wallet.pending_withdrawals)}</p></div>
  <div class="card"><h2>Account overview</h2><p>${esc(S.user.email)} · profile ${pc.percent}% complete</p><progress value="${pc.percent}" max="100" style="width:100%"></progress><div>${Object.entries(pc.checks).map(([k, v]) => `<small>${v ? '✓' : '○'} ${esc(k)}</small>`).join(' · ')}</div></div>
  <div class="card table-wrap"><h2>Recent listings</h2><table>${recent.rows.map((l) => `<tr><td><a href="#/listing/${l.id}">${esc(l.listing_code)}</a></td><td>${esc(l.service_name)}</td><td>${badge(l.status)}</td><td>${money(l.price)}</td></tr>`).join('') || '<tr><td>None yet</td></tr>'}</table></div>
  <div class="card"><h2>Important announcements</h2>${ann.slice(0, 3).map((a) => `<div><b>${esc(a.title)}</b> <small>${esc(a.body)}</small></div>`).join('') || 'None.'}</div>
  <div class="card"><h2>Recent activity</h2>${d.activity.map((a) => `<div>${esc(a.listing_code)} → ${badge(a.to_status)} <small>${date(a.created_at)}</small></div>`).join('') || 'Nothing yet.'}</div>
  <div class="card"><h2>Latest notifications</h2>${d.notifications.map((n) => `<div><b>${esc(n.title)}</b> <small>${esc(n.body || '')}</small></div>`).join('') || 'None.'}</div>`;
};

let SELL = null;
const NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'-]{0,59}$/u;
P.sell = async () => {
  const [cats, ex, sv] = await Promise.all([api('/categories'), api('/examples'), api('/surname-video')]);
  SELL = { cats, ex, sv, w: { step: 1 }, promptDismissed: false };
  return `<h1>Sell a service</h1><div class="card"><div id="prog"></div></div><div class="card" id="wiz"></div><div id="modal"></div>`;
};
P.sell.bind = () => {
  const { cats, ex, sv } = SELL; const w = SELL.w;
  const labels = ['Screenshot', 'Email', 'First name', 'Surname', 'Date & category', 'Price', 'Preview'];
  const isImg = (u) => /\.(png|jpe?g|webp)(\?|$)/i.test(u || '');
  const setMain = (text, fn) => { if (!tg) return; if (window.__mainFn) tg.MainButton.offClick(window.__mainFn); window.__mainFn = fn; tg.MainButton.setText(text); tg.MainButton.onClick(fn); tg.MainButton.show(); };
  const err = (m) => { const e = $('#err'); if (e) e.textContent = m || ''; };
  const nav = (next = 'Next') => `<div id="err" class="err"></div><div class="row"><button type="button" class="sec" id="back" ${w.step === 1 ? 'disabled' : ''}>Back</button><button type="button" id="next">${next}</button></div>`;
  const openVideo = () => {
    if (!sv) { alert('The tutorial video has not been added yet.'); return; }
    $('#modal').innerHTML = `<div class="modal"><div class="card"><h2>${esc(sv.title)}</h2>${sv.type === 'video' ? `<video controls playsinline style="width:100%" src="${esc(sv.video_url)}" ${sv.thumbnail_url ? `poster="${esc(sv.thumbnail_url)}"` : ''}></video>` : `<p><a target="_blank" rel="noopener" href="${esc(sv.video_url)}">Open video</a></p>`}${sv.explanation ? `<p>${esc(sv.explanation)}</p>` : ''}<button id="mc">Close</button></div></div>`;
    $('#mc').onclick = () => { $('#modal').innerHTML = ''; };
  };
  const go = (n) => { w.step = n; render(); };
  const bindNav = (onNext) => { $('#back').onclick = () => { const e = $('#err'); go(w.step - 1); }; $('#next').onclick = onNext; setMain(w.step === 7 ? 'Confirm Submission' : 'Next', onNext); };

  async function render() {
    $('#prog').innerHTML = `<b>Step ${w.step} of 7: ${labels[w.step - 1]}</b><progress value="${w.step}" max="7" style="width:100%"></progress>`;
    const box = $('#wiz');
    if (w.step === 1) {
      box.innerHTML = `<h2>Upload ONE screenshot</h2><p>${esc(ex.instructions)}</p>${ex.examples.map((e) => `<div class="card"><b>Example: ${esc(e.title)}</b><p>${esc(e.body || '')}</p>${isImg(e.media_url) ? `<img style="max-width:100%;border-radius:10px" src="${esc(e.media_url)}" alt="Example screenshot">` : (e.media_url ? `<a target="_blank" rel="noopener" href="${esc(e.media_url)}">View example</a>` : '')}</div>`).join('')}<label>Screenshot (PNG/JPEG/WebP, max 5 MB)</label><input id="shot" type="file" accept="image/png,image/jpeg,image/webp">${w.shot ? `<p>Selected: ${esc(w.shot.name)}</p>` : ''}${nav()}`;
      bindNav(() => { const f = $('#shot').files[0] || w.shot; if (!f) return err('Select one screenshot'); if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return err('Only PNG, JPEG or WebP'); if (f.size > 5 * 1048576) return err('Screenshot must be under 5 MB'); w.shot = f; go(2); });
    } else if (w.step === 2) {
      box.innerHTML = `<h2>Your email address</h2>${field('email', 'Email address', 'email', `value="${esc(w.email || '')}"`)}${nav()}`;
      bindNav(() => { const v = val('email').trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return err('Enter a valid email address'); w.email = v; go(3); });
    } else if (w.step === 3) {
      box.innerHTML = `<h2>Your first name</h2><p>Enter your own first name.</p>${field('firstName', 'First name', 'text', `value="${esc(w.firstName || '')}" maxlength=60`)}${nav()}`;
      bindNav(() => { const v = val('firstName').trim(); if (!NAME_RE.test(v)) return err('Enter a valid first name'); w.firstName = v; go(4); });
    } else if (w.step === 4) {
      box.innerHTML = `<h2>Your surname</h2><div class="row"><button type="button" class="sec" id="howsur">How to Find Your Surname?</button></div><div id="sprompt"></div>${field('surname', 'Surname', 'text', `value="${esc(w.surname || '')}" maxlength=60`)}${nav()}`;
      $('#howsur').onclick = openVideo;
      $('#surname').onfocus = () => { if (SELL.promptDismissed || !sv) return; $('#sprompt').innerHTML = `<div class="card" style="border-color:var(--g)">Not sure where to find your surname? <button type="button" id="watch">Watch video</button> <button type="button" class="sec" id="dismiss">Dismiss</button></div>`; $('#watch').onclick = openVideo; $('#dismiss').onclick = () => { SELL.promptDismissed = true; $('#sprompt').innerHTML = ''; }; };
      bindNav(() => { const v = val('surname').trim(); if (!NAME_RE.test(v)) return err('Enter a valid surname'); w.surname = v; go(5); });
    } else if (w.step === 5) {
      box.innerHTML = `<h2>Service category & creation date</h2><label>Category</label><select id="category">${cats.map((c) => `<option value="${esc(c.category_code)}" ${w.category === c.category_code ? 'selected' : ''}>${esc(c.category_name)}</option>`).join('')}</select>${field('serviceDate', 'Account / service creation date (if applicable)', 'date', `value="${esc(w.date || '')}"`)}<label>Description (optional)</label><textarea id="description" rows="3" maxlength="1000">${esc(w.description || '')}</textarea>${nav()}`;
      bindNav(async () => { w.category = val('category'); w.date = val('serviceDate'); w.description = val('description'); try { w.quote = await api(`/quote?category=${encodeURIComponent(w.category)}&date=${encodeURIComponent(w.date)}`); } catch (e) { return err(e.message); } if (!w.quote.eligible) return err('Not eligible: ' + w.quote.reason); go(6); });
    } else if (w.step === 6) {
      box.innerHTML = `<h2>Calculated price</h2><p style="font-size:1.6rem"><b>${money(w.quote.price)}</b></p><p>${w.quote.snapshot.promo_applied ? 'Promotional pricing applied. ' : ''}Calculated from ZOVO Seller pricing rules.</p>${nav()}`;
      bindNav(() => go(7));
    } else {
      const rules = (w.quote.snapshot.eligibility_rules || []);
      const url = URL.createObjectURL(w.shot);
      box.innerHTML = `<h2>Final preview</h2><img style="max-width:100%;max-height:260px;border-radius:10px" src="${url}" alt="Screenshot preview"><table><tr><th>Email</th><td>${esc(w.email)}</td></tr><tr><th>First name</th><td>${esc(w.firstName)}</td></tr><tr><th>Surname</th><td>${esc(w.surname)}</td></tr><tr><th>Creation date</th><td>${esc(w.date || 'n/a')}</td></tr><tr><th>Category</th><td>${esc(cats.find((c) => c.category_code === w.category).category_name)}</td></tr><tr><th>Price</th><td><b>${money(w.quote.price)}</b></td></tr><tr><th>Eligibility rules</th><td>${rules.map((r) => esc(r)).join('<br>') || 'None'}</td></tr></table><div id="err" class="err"></div><div class="row"><button type="button" id="next">Confirm Submission</button><button type="button" class="sec" id="back">Edit</button><button type="button" class="sec" id="cancel">Cancel</button></div>`;
      $('#back').onclick = () => go(1); $('#cancel').onclick = () => { SELL.w = { step: 1 }; location.hash = '#/dashboard'; };
      const confirmFn = async () => {
        const btn = $('#next'); if (btn.disabled) return; btn.disabled = true;
        const fd = new FormData(); fd.append('category', w.category); fd.append('email', w.email); fd.append('firstName', w.firstName); fd.append('surname', w.surname); fd.append('serviceDate', w.date || ''); fd.append('description', w.description || ''); fd.append('screenshot', w.shot);
        try { const res = await api('/listings', { method: 'POST', body: fd }); SELL.w = { step: 1 }; location.hash = `#/listing/${res.id}`; } catch (e) { btn.disabled = false; err(e.message); }
      };
      $('#next').onclick = confirmFn; setMain('Confirm Submission', confirmFn);
    }
  }
  render();
};

P.bulk = async () => `<h1>Bulk submission</h1><div class="card"><p>Columns: <code>category_code,email,first_name,surname,service_date,description</code> (date and description optional; YYYY-MM-DD). Upload a CSV or paste text. No passwords or keys are accepted.</p><p><a class="btn" href="/api/bulk/template">Download CSV template</a></p><input type="file" id="file" accept=".csv,text/csv,text/plain"><label>Or paste</label><textarea id="text" rows="6"></textarea><div id="err" class="err"></div><div class="row"><button id="validate">Validate</button><button class="sec" id="errrep">Download error report</button></div></div><div id="res"></div>`;
P.bulk.bind = () => {
  const body = () => { const fd = new FormData(); const f = $('#file').files[0]; if (f) fd.append('file', f); else fd.append('text', val('text')); return fd; };
  $('#errrep').onclick = async () => { try { const r = await fetch('/api/bulk/error-report', { method: 'POST', headers: { 'X-CSRF-Token': S.csrf }, credentials: 'same-origin', body: body() }); if (!r.ok) throw new Error((await r.json()).error); const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'bulk-errors.csv'; a.click(); } catch (e) { showErr(e); } };
  $('#validate').onclick = async () => { try { const r = await api('/bulk/preview', { method: 'POST', body: body() }); $('#err').textContent = '';
    $('#res').innerHTML = `<div class="card"><h2>Summary: ${r.summary.valid} valid / ${r.summary.invalid} invalid of ${r.summary.total}</h2><div class="table-wrap"><table><tr><th>Row</th><th>Category</th><th>Email</th><th>Name</th><th>Result</th></tr>${r.valid.map((x) => `<tr><td>${x.row}</td><td>${esc(x.category_code)}</td><td>${esc(x.email)}</td><td>${esc(x.first_name)} ${esc(x.surname)}</td><td class="ok">OK · ${money(x.price)}</td></tr>`).join('')}${r.invalid.map((x) => `<tr><td>${x.row}</td><td>${esc(x.category_code)}</td><td>${esc(x.email)}</td><td>${esc(x.first_name)} ${esc(x.surname)}</td><td class="err">${esc(x.errors.join(', '))}</td></tr>`).join('')}</table></div>${r.valid.length ? '<button id="go">Submit valid rows</button>' : ''}</div>`;
    const go = $('#go'); if (go) go.onclick = async () => { go.disabled = true; try { const s = await api('/bulk/submit', { method: 'POST', body: body() }); $('#res').innerHTML = `<div class="card ok">Created ${s.created.length} listings: ${esc(s.created.join(', '))}. Failed: ${s.failed.length}</div>`; } catch (e) { go.disabled = false; showErr(e); } };
  } catch (e) { showErr(e); } };
};

P.listings = async (arg, q) => {
  const p = new URLSearchParams({ status: q.get('status') || 'all', q: q.get('q') || '', page: q.get('page') || 1, sort: q.get('sort') || 'created_at', dir: q.get('dir') || 'desc', category: q.get('category') || '' });
  const r = await api('/listings?' + p);
  const page = Number(p.get('page')); const pages = Math.max(1, Math.ceil(r.total / 10));
  const link = (o) => '#/listings?' + new URLSearchParams({ ...Object.fromEntries(p), ...o });
  return `<h1>My listings</h1><p><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="/api/listings-export">Export listing history (CSV)</a></p><div class="row">${['all', 'pending', 'under_review', 'approved', 'rejected', 'paid'].map((s) => `<a class="badge ${p.get('status') === s ? 'approved' : ''}" href="${link({ status: s, page: 1 })}">${s.replace('_', ' ')}</a>`).join('')}</div>
  <div class="card"><form id="sf" class="row"><input id="q" placeholder="Search ID or name" value="${esc(p.get('q'))}" style="max-width:260px"><select id="sort"><option value="created_at">Date</option><option value="price">Price</option><option value="status">Status</option></select><select id="dir"><option value="desc">Newest/High</option><option value="asc">Oldest/Low</option></select><button>Apply</button></form></div>
  <div class="card table-wrap"><table><tr><th>ID</th><th>Service</th><th>Email</th><th>Shot</th><th>Status</th><th>Amount</th><th>Submitted</th><th>Paid</th><th>Reason</th></tr>${r.rows.map((l) => `<tr><td><a href="#/listing/${l.id}">${esc(l.listing_code)}</a></td><td>${esc(l.service_name)}<br><small>${esc(l.category_code)}</small></td><td>${esc(l.contact_email || '')}</td><td>${l.screenshot ? `<a target="_blank" href="/api/files/${esc(l.screenshot.split('/').pop())}">view</a>` : ''}</td><td>${badge(l.status)}</td><td>${money(l.price)}</td><td>${date(l.created_at)}</td><td>${date(l.paid_at)}</td><td>${esc(l.rejection_reason || '')}${l.proof_url ? `<br><a href="${esc(l.proof_url)}" target="_blank" rel="noopener">View admin screenshot</a>` : ''}</td></tr>`).join('') || '<tr><td colspan=9>No listings</td></tr>'}</table></div>
  <div class="row">${page > 1 ? `<a class="btn" href="${link({ page: page - 1 })}">Prev</a>` : ''}<span>Page ${page}/${pages}</span>${page < pages ? `<a class="btn" href="${link({ page: page + 1 })}">Next</a>` : ''}</div>`;
};
P.listings.bind = (arg, q) => { $('#sort').value = q.get('sort') || 'created_at'; $('#dir').value = q.get('dir') || 'desc'; $('#sf').onsubmit = (e) => { e.preventDefault(); location.hash = '#/listings?' + new URLSearchParams({ status: q.get('status') || 'all', q: val('q'), sort: val('sort'), dir: val('dir'), page: 1 }); }; };
P.listing = async (id) => {
  const l = await api('/listings/' + encodeURIComponent(id));
  return `<h1>${esc(l.listing_code)}</h1><div class="card"><p>${esc(l.service_name)} · ${badge(l.status)} · <b>${money(l.price)}</b></p><p>${esc(l.description || '')}</p><p>Email: ${esc(l.contact_email || '')} · Name: ${esc(l.first_name || '')} ${esc(l.surname || '')}</p>${(l.pricing_snapshot && l.pricing_snapshot.eligibility_rules || []).length ? `<p><small>Eligibility: ${l.pricing_snapshot.eligibility_rules.map(esc).join('; ')}</small></p>` : ''}${l.rejection_reason ? `<p class="err">Rejected: ${esc(l.rejection_reason)}</p>${l.proof_url ? `<p><a href="${esc(l.proof_url)}" target="_blank" rel="noopener">View admin screenshot</a></p>` : ''}<a class="btn" href="#/ticket-new?listing=${l.id}">Appeal via support</a>` : ''}${l.screenshot ? `<p><img style="max-width:100%;border-radius:10px" src="/api/files/${esc(l.screenshot.split('/').pop())}" alt="Screenshot"></p>` : ''}</div><div class="card"><h2>Activity</h2>${l.history.map((h) => `<div>${badge(h.to_status)} ${esc(h.note || '')} <small>${new Date(h.created_at).toLocaleString()}</small></div>`).join('')}</div>`;
};

P.wallet = async () => { const w = await api('/wallet'); const st = (l, v) => `<div class="card stat"><b>${money(v)}</b><span>${l}</span></div>`; return `<h1>Wallet</h1><div class="grid">${st('Total earnings', w.total_earnings)}${st('Available', w.available)}${st('On hold', w.hold)}${st('Withdrawn', w.withdrawn)}${st('Pending withdrawals', w.pending_withdrawals)}${st('Lifetime', w.lifetime)}</div><a class="btn" href="#/payout">Withdraw</a>`; };
P.payout = async () => {
  const [a, s, w] = await Promise.all([api('/payout-accounts'), api('/withdrawal-settings'), api('/wallet')]);
  return `<h1>Payout</h1><div class="card"><h2>Withdraw</h2><p>Available ${money(w.available)} · Min ${money(s.min)} · Max ${money(s.max)} · Fee ${money(s.fee)} · Processing: ${esc(s.processing_time)}</p>
  <label>Payout account</label><select id="acct">${a.map((x) => `<option value="${x.id}">${esc(x.masked)} (${esc(x.holder_name)})</option>`).join('')}</select>${field('amount', 'Amount', 'number', 'min=1 step=0.01')}<div id="err" class="err"></div><button id="wd" ${a.length ? '' : 'disabled'}>Request withdrawal</button></div>
  <form id="af" class="card"><h2>Add payout account</h2><select id="method"><option value="upi">UPI</option><option value="bank">Bank transfer</option></select>${field('holderName', 'Account holder name')}<div id="upiF">${field('upi', 'UPI ID')}</div><div id="bankF" style="display:none">${field('bankName', 'Bank name')}${field('accountNumber', 'Account number')}${field('ifsc', 'IFSC')}</div><div id="err2" class="err"></div><button>Save account</button></form>
  <div class="card"><h2>Saved</h2>${a.map((x) => `<div class="row">${esc(x.masked)} · ${esc(x.holder_name)} <button class="sec del" data-id="${x.id}">Remove</button></div>`).join('') || 'None'}</div>`;
};
P.payout.bind = () => {
  const idem = crypto.randomUUID();
  $('#method').onchange = () => { $('#upiF').style.display = val('method') === 'upi' ? '' : 'none'; $('#bankF').style.display = val('method') === 'bank' ? '' : 'none'; };
  $('#wd').onclick = async (e) => { e.target.disabled = true; try { await api('/withdrawals', { method: 'POST', idem, body: { bankAccountId: val('acct'), amount: val('amount') } }); location.hash = '#/withdrawals'; } catch (x) { e.target.disabled = false; showErr(x); } };
  $('#af').onsubmit = async (e) => { e.preventDefault(); try { await api('/payout-accounts', { method: 'POST', body: { method: val('method'), holderName: val('holderName'), upi: val('upi'), bankName: val('bankName'), accountNumber: val('accountNumber'), ifsc: val('ifsc') } }); route(); } catch (x) { $('#err2').textContent = x.message; } };
  document.querySelectorAll('.del').forEach((b) => b.onclick = async () => { try { await api('/payout-accounts/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { alert(x.message); } });
};
const tbl = (head, rows) => `<div class="card table-wrap"><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan="${head.length}">Nothing yet</td></tr>`}</table></div>`;
P.transactions = async () => { const r = await api('/transactions'); return '<h1>Transaction history</h1><p><a class="btn sec" style="background:var(--bg);color:var(--tx)" href="/api/wallet-statement">Export wallet statement (CSV)</a></p>' + tbl(['ID', 'Type', 'Amount', 'Listing', 'Ref', 'Date', 'Receipt'], r.map((t) => `<tr><td>${esc(t.txn_code)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td><td>${esc(t.listing_code || '')}</td><td>${esc(t.reference || '')}</td><td>${date(t.created_at)}</td><td><a target="_blank" rel="noopener" href="/api/receipts/${esc(t.txn_code)}">Receipt</a></td></tr>`)); };
P.withdrawals = async () => { const r = await api('/withdrawals'); return '<h1>Withdrawal history</h1>' + tbl(['ID', 'Amount', 'To', 'Status', 'Reason / Ref', 'Date'], r.map((w) => `<tr><td>${esc(w.withdrawal_code)}</td><td>${money(w.amount)}</td><td>${esc(w.masked)}</td><td>${badge(w.status)}</td><td>${esc(w.rejection_reason || w.payment_reference || '')}</td><td>${date(w.created_at)}</td></tr>`)); };
P.referrals = async () => { const [r, h] = await Promise.all([api('/referrals'), api('/referral-history')]); return `<h1>Referrals</h1><div class="grid"><div class="card stat"><b>${r.total}</b><span>Total</span></div><div class="card stat"><b>${r.qualified}</b><span>Qualified</span></div><div class="card stat"><b>${r.pending_referrals}</b><span>Pending</span></div><div class="card stat"><b>${money(r.paid_rewards)}</b><span>Rewards paid</span></div></div><div class="card"><p>Your code: <b>${esc(r.code)}</b></p><input readonly value="${esc(r.link)}"><p>Website link: ${esc(location.origin)}/#/register?ref=${esc(r.code)}</p></div><h2>Referral history</h2>` + tbl(['Name', 'Joined', 'Qualified', 'Reward'], h.map((x) => `<tr><td>${esc(x.name)}</td><td>${date(x.created_at)}</td><td>${x.qualified ? 'Yes' : 'Pending'}</td><td>${x.reward ? money(x.reward) : '-'}</td></tr>`)); };
P.leaderboard = async () => { const r = await api('/leaderboard'); return '<h1>Referral leaderboard</h1>' + tbl(['#', 'Name', 'Qualified', 'Total'], r.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td>${x.qualified}</td><td>${x.total}</td></tr>`)); };
P.announcements = async () => { const r = await api('/announcements'); return '<h1>Announcements</h1>' + (r.map((a) => `<div class="card"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${date(a.created_at)}</small></div>`).join('') || '<div class="card">None.</div>'); };
P.tickets = async () => { const r = await api('/tickets'); return `<h1>Support tickets</h1><a class="btn" href="#/ticket-new">New ticket</a>` + tbl(['ID', 'Subject', 'Category', 'Status', 'Updated'], r.map((t) => `<tr><td><a href="#/ticket/${t.ticket_code}">${esc(t.ticket_code)}</a>${Number(t.unread) ? ' <span class="badge open">new</span>' : ''}</td><td>${esc(t.subject)}</td><td>${esc(t.category)}</td><td>${badge(t.status)}</td><td>${date(t.updated_at)}</td></tr>`)); };
P['ticket-new'] = async (a, q) => { const c = await api('/support-context'); return `<h1>Create support ticket</h1><form id="f" class="card"><label>Category</label><select id="category">${['listing', 'payment', 'withdrawal', 'account', 'technical', 'other'].map((x) => `<option value="${x}">${x}</option>`).join('')}</select>${field('subject', 'Subject', 'text', 'required maxlength=200')}<label>Related rejected listing (auto-listed)</label><select id="listingId"><option value="">None</option>${c.rejected.map((l) => `<option value="${l.id}" ${q.get('listing') === l.id ? 'selected' : ''}>${esc(l.listing_code)} — ${esc(l.rejection_reason)}</option>`).join('')}</select><label>Message</label><textarea id="body" rows="5" required></textarea><div id="err" class="err"></div><button>Submit</button></form>`; };
P['ticket-new'].bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); try { const t = await api('/tickets', { method: 'POST', body: { category: val('category'), subject: val('subject'), body: val('body'), listingId: val('listingId') || null } }); location.hash = '#/ticket/' + t.ticket_code; } catch (x) { showErr(x); } }; };
P.ticket = async (id) => { const t = await api('/tickets/' + encodeURIComponent(id)); return `<h1>${esc(t.ticket_code)} · ${esc(t.subject)}</h1><p>${badge(t.status)}</p><div class="card">${t.messages.map((m) => `<div class="msg ${m.sender}"><b>${m.sender === 'admin' ? 'Support' : 'You'}</b> <small>${new Date(m.created_at).toLocaleString()} · ${esc(m.source)}</small><br>${esc(m.body)}</div>`).join('')}</div>${t.status !== 'closed' ? `<form id="f" class="card"><textarea id="body" rows="3" required></textarea><div id="err" class="err"></div><button>Send reply</button></form>` : ''}`; };
P.ticket.bind = (id) => { const f = $('#f'); if (f) f.onsubmit = async (e) => { e.preventDefault(); try { await api(`/tickets/${encodeURIComponent(id)}/reply`, { method: 'POST', body: { body: val('body') } }); route(); } catch (x) { showErr(x); } }; };
P.notifications = async () => { const r = await api('/notifications'); api('/notifications/read', { method: 'POST' }).catch(() => {}); return '<h1>Notifications</h1>' + (r.map((n) => `<div class="card" style="${n.read ? '' : 'border-color:var(--g)'}"><b>${esc(n.title)}</b><p>${esc(n.body || '')}</p><small>${new Date(n.created_at).toLocaleString()}</small></div>`).join('') || '<div class="card">None.</div>'); };
const content = (kind, title) => async () => { const r = await api('/tutorials?kind=' + kind); return `<h1>${title}</h1>` + (r.map((t) => `<div class="card"><small>${esc(t.category || '')}</small><h2>${esc(t.title)}</h2><p>${esc(t.body || '')}</p>${t.media_url ? (t.media_type === 'image' ? `<img style="max-width:100%" src="${esc(t.media_url)}" alt="">` : `<a target="_blank" rel="noopener" href="${esc(t.media_url)}">Open ${esc(t.media_type || 'link')}</a>`) : ''}</div>`).join('') || '<div class="card">Nothing published yet.</div>'); };
P.help = async () => { const [h, f] = await Promise.all([content('help', 'Help Center')(), api('/faqs')]); return h + '<h2>Frequently asked questions</h2>' + (f.map((q) => `<div class="card"><b>${esc(q.question)}</b><p>${esc(q.answer)}</p></div>`).join('') || '<div class="card">No FAQs yet.</div>'); };
P.tutorials = async () => { const r = await api('/tutorials?kind=tutorial'); const done = r.filter((t) => t.completed).length; return `<h1>Tutorials</h1><div class="card">Progress: ${done}/${r.length}<progress value="${done}" max="${r.length || 1}" style="width:100%"></progress></div>` + (r.map((t) => `<div class="card"><small>${esc(t.category || '')}</small><h2>${esc(t.title)}</h2><p>${esc(t.body || '')}</p>${t.media_url ? (t.media_type === 'image' ? `<img style="max-width:100%" src="${esc(t.media_url)}" alt="">` : t.media_type === 'video' && t.media_url.startsWith('/media/') ? `<video controls playsinline style="width:100%" src="${esc(t.media_url)}" ${t.thumbnail_url ? `poster="${esc(t.thumbnail_url)}"` : ''}></video>` : `<a target="_blank" rel="noopener" href="${esc(t.media_url)}">Open ${esc(t.media_type || 'link')}</a>`) : ''}<p>${t.completed ? '<span class="badge approved">Completed</span>' : `<button class="sec tdone" data-id="${t.id}">Mark as completed</button>`}</p></div>`).join('') || '<div class="card">Nothing published yet.</div>'); };
P.tutorials.bind = () => document.querySelectorAll('.tdone').forEach((b) => b.onclick = async () => { await api(`/tutorials/${b.dataset.id}/progress`, { method: 'POST' }); route(); });
P.profile = async () => `<h1>Profile</h1><form id="f" class="card">${field('fullName', 'Full name', 'text', `value="${esc(S.user.full_name)}"`)}<p>Email: ${esc(S.user.email)}</p><div id="err" class="err"></div><button>Save</button></form>`;
P.profile.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/profile', { method: 'PUT', body: { fullName: val('fullName') } }); S.user.full_name = val('fullName'); $('#err').className = 'ok'; $('#err').textContent = 'Saved'; } catch (x) { showErr(x); } }; };
P.security = async () => { const [ses, act] = await Promise.all([api('/sessions'), api('/security-activity')]); return `<h1>Security</h1><form id="f" class="card"><h2>Change password</h2>${field('currentPassword', 'Current password', 'password')}${field('newPassword', 'New password', 'password')}${field('confirmPassword', 'Confirm', 'password')}<div id="err" class="err"></div><button>Update</button></form><div class="card"><h2>Active sessions & devices</h2>${tbl(['Device', 'IP', 'Signed in', ''], ses.map((x) => `<tr><td>${esc((x.user_agent || '').slice(0, 60))}${x.current ? ' <span class="badge approved">this device</span>' : ''}</td><td>${esc(x.ip || '')}</td><td>${new Date(x.created_at).toLocaleString()}</td><td>${x.current ? '' : `<button class="sec revoke" data-id="${x.id}">Sign out</button>`}</td></tr>`))}</div><div class="card"><h2>Security activity</h2>${act.map((a) => `<div>${esc(a.action)} <small>${esc(a.ip || '')} · ${new Date(a.created_at).toLocaleString()}</small></div>`).join('') || 'None'}</div><div class="card"><h2>Delete account</h2><p>Submits a deletion request and signs you out.</p><button class="danger" id="del">Request account deletion</button></div>`; };
P.security.bind = () => { document.querySelectorAll('.revoke').forEach((b) => b.onclick = async () => { await api('/sessions/' + b.dataset.id, { method: 'DELETE' }); route(); });
  $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: val('currentPassword'), newPassword: val('newPassword'), confirmPassword: val('confirmPassword') } }); $('#err').className = 'ok'; $('#err').textContent = 'Password updated'; } catch (x) { showErr(x); } };
  $('#del').onclick = async () => { if (confirm('Request deletion of your account?')) { await api('/auth/request-deletion', { method: 'POST' }); S.user = null; location.hash = '#/home'; route(); } }; };
P['notif-settings'] = async () => { const p = await api('/notification-preferences'); return `<h1>Notification settings</h1><form id="f" class="card">${['website', 'telegram', 'email'].map((k) => `<label><input type="checkbox" id="${k}" ${p[k] ? 'checked' : ''} style="width:auto"> ${k}</label><br>`).join('')}<button>Save</button></form>`; };
P['notif-settings'].bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); await api('/notification-preferences', { method: 'PUT', body: { website: $('#website').checked, telegram: $('#telegram').checked, email: $('#email').checked } }); alert('Saved'); }; };
P.telegram = async () => `<h1>Connected Telegram account</h1><div class="card">${S.telegram ? `<p class="ok">Linked${S.telegram.username ? ' as @' + esc(S.telegram.username) : ''}.</p><button class="danger" id="unlink">Unlink</button>` : `<p>Not linked.</p>${tg ? '<button id="linkmini">Link this Telegram account</button>' : '<button id="code">Generate link code</button><p>Send <code>/link CODE</code> to the seller bot within 10 minutes.</p><div id="codeout"></div>'}`}<div id="err" class="err"></div></div>`;
P.telegram.bind = () => {
  const u = $('#unlink'); if (u) u.onclick = async () => { await api('/auth/telegram/link', { method: 'DELETE' }); S.telegram = null; route(); };
  const c = $('#code'); if (c) c.onclick = async () => { const r = await api('/auth/telegram/link-code', { method: 'POST' }); $('#codeout').innerHTML = `<h2>${esc(r.code)}</h2>`; };
  const m = $('#linkmini'); if (m) m.onclick = async () => { try { await api('/auth/telegram/link', { method: 'POST', body: { initData: tg.initData } }); await boot(); route(); } catch (x) { showErr(x); } };
};
P.logout = async () => { await api('/auth/logout', { method: 'POST' }); S.user = null; S.csrf = null; location.hash = '#/home'; return ''; };

let socket = null;
async function route() {
  if (tg) { tg.MainButton.hide(); if (window.__mainFn) { tg.MainButton.offClick(window.__mainFn); window.__mainFn = null; } }
  const { page, arg, q } = parseHash();
  const root = $('#root');
  if (!S.user && !PUBLIC.has(page)) { location.hash = '#/login'; return; }
  if (S.user && ['login', 'register', 'home'].includes(page)) { location.hash = '#/dashboard'; return; }
  if (R[page]) { root.innerHTML = R[page](arg, q); if (H[page]) H[page](); return; }
  const key = page === 'ticket' || page === 'listing' ? page : page;
  const fn = P[key];
  if (!fn) { root.innerHTML = shell('', '<div class="card">Page not found.</div>'); bindShell(); return; }
  try {
    const html = await fn(arg, q);
    if (page === 'logout') { route(); return; }
    root.innerHTML = shell(key, html); bindShell();
    if (fn.bind) fn.bind(arg, q);
    if (tg) { tg.BackButton[['dashboard'].includes(page) ? 'hide' : 'show'](); }
  } catch (e) {
    if (e.status === 401) { S.user = null; location.hash = '#/login'; return; }
    root.innerHTML = shell(page, `<div class="card err">${esc(e.message)}</div>`); bindShell();
  }
}

async function boot() {
  const me = await api('/auth/me').catch(() => ({ user: null }));
  S.user = me.user; S.telegram = me.telegram || null; if (me.csrf) S.csrf = me.csrf;
  if (S.user && !socket && window.io) {
    socket = io(); socket.on('notification', (n) => { const t = document.createElement('div'); t.className = 'card'; t.style.cssText = 'position:fixed;right:12px;top:12px;z-index:50;max-width:300px'; t.innerHTML = `<b>${esc(n.title)}</b><br>${esc(n.body || '')}`; document.body.appendChild(t); setTimeout(() => t.remove(), 5000); });
    ['listing:update', 'ticket:update'].forEach((ev) => socket.on(ev, () => { const p = parseHash().page; if (['dashboard', 'listings', 'listing', 'tickets', 'ticket', 'wallet'].includes(p)) route(); }));
  }
}

(async () => {
  try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
  if (tg) { // Telegram Mini App: theme, safe area, back button, auto sign-in via verified initData
    tg.ready(); tg.expand();
    if (tg.colorScheme) document.documentElement.dataset.theme = tg.colorScheme;
    tg.BackButton.onClick(() => history.back());
  }
  await boot();
  if (!S.user && tg) {
    try { const r = await api('/auth/telegram', { method: 'POST', body: { initData: tg.initData } }); S.csrf = r.csrf; await boot(); } catch (e) { /* not linked yet: normal login, then link */ }
  }
  window.addEventListener('hashchange', route);
  route();
})();
