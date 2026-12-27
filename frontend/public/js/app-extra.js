'use strict';
// ZOVO Seller app additions: Firebase login, dynamic sell form, gift cards, live chat, GST-aware payout, announcement popups,
// sounds, branding and feature switches. Loaded after app.js; reuses its helpers ($, esc, api, P, R, H, MENU ...).
let CFG = { brand: { name: 'ZOVO Seller', logo: '/assets/logo.svg', favicon: '/assets/favicon.svg' }, firebase: { enabled: false }, features: {}, sounds: {}, gst: { percent: 0 }, withdrawal_methods: ['bank', 'upi'], telegram: {} };
const cfgReady = fetch('/api/public/config', { cache: 'no-store' }).then((r) => r.json()).then((c) => { CFG = c; }).catch(() => {});
const feat = (k) => CFG.features[k] !== false;
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  sget: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, sset: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};

// ---------- remember ?tg= (from the bot) and ?ref= from the URL hash ----------
(function captureParams() {
  const q = new URLSearchParams((location.hash.split('?')[1] || ''));
  if (q.get('tg')) store.set('finzo_tg', q.get('tg'));
  if (q.get('ref')) store.set('finzo_ref', q.get('ref'));
})();

// ---------- sounds ----------
function playSound(evt) {
  const url = CFG.sounds && (CFG.sounds[evt] || (evt !== 'error' && evt.endsWith('_ok') ? CFG.sounds.success : null));
  if (!url) return;
  try { const a = new Audio(url); a.volume = 0.8; a.play().catch(() => {}); } catch { /* autoplay blocked */ }
}
const SOUND_RULES = [[/^\/auth\/(login|firebase)/, 'login'], [/^\/listings$/, 'listing_submitted'], [/^\/withdrawals$/, 'withdrawal_requested'], [/^\/gift-cards\/.+\/buy/, 'giftcard'], [/^\/(tickets|chat)/, 'ticket']];
const _api = api;
api = async function (path, opts = {}) { // eslint-disable-line no-global-assign
  try {
    const r = await _api(path, opts);
    if ((opts.method || 'GET') === 'POST') { const hit = SOUND_RULES.find(([re]) => re.test(path)); playSound(hit ? hit[1] : 'success'); }
    return r;
  } catch (e) { if (e.status !== 401) playSound('error'); throw e; }
};

// ---------- menu additions + feature switches ----------
MENU[1][1].push(['giftcards', 'Gift Cards', 'wallet']);
MENU[2][1] = [['referrals', 'Referrals', 'users'], ['leaderboard', 'Leaderboard', 'users'], ['giveaways', 'Giveaways', 'users'], ['prizes', 'My Prizes', 'users'], ['announcements', 'Announcements', 'bell']];
MENU[3][1].unshift(['chat', 'Live Chat', 'help']);
MENU[4][1].splice(MENU[4][1].length - 1, 0, ['legal', 'Legal & Policies', 'help']);
const MENU_FEATURE = { sell: 'sell', bulk: 'bulk', listings: 'mylistings', payout: 'payout', withdrawals: 'withdrawals', giftcards: 'giftcards', referrals: 'referrals', leaderboard: 'leaderboard', giveaways: 'giveaways', prizes: 'giveaways', tickets: 'support', 'ticket-new': 'support', chat: 'livechat', tutorials: 'tutorials' };
let menuFiltered = false;
function filterMenu() {
  if (menuFiltered) return; menuFiltered = true;
  MENU.forEach((g) => { g[1] = g[1].filter(([k]) => !MENU_FEATURE[k] || feat(MENU_FEATURE[k])); });
}

// ---------- branding ----------
function applyBrand() {
  const name = CFG.brand.name;
  document.title = name; const fav = document.querySelector('link[rel=icon]'); if (fav && CFG.brand.favicon) fav.href = CFG.brand.favicon;
  document.querySelectorAll('img[src="/assets/logo.svg"]').forEach((i) => { i.src = CFG.brand.logo; });
  if (name === 'ZOVO Seller') return;
  const w = document.createTreeWalker($('#root'), NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) if (n.nodeValue.includes('ZOVO Seller')) n.nodeValue = n.nodeValue.replace(/ZOVO Seller/g, name);
}

// ---------- Firebase auth pages ----------
const fbOn = () => CFG.firebase && CFG.firebase.enabled;
let fbLoading = null;
function loadFirebase() {
  if (!fbOn()) return Promise.reject(new Error('Firebase is not configured'));
  if (window.FB && window.FB.init) return Promise.resolve(window.FB.init(CFG.firebase.config));
  if (!fbLoading) fbLoading = new Promise((res, rej) => { const s = document.createElement('script'); s.type = 'module'; s.src = '/js/firebase-client.js'; s.onerror = () => rej(new Error('Could not load the sign-in service')); window.addEventListener('fb-ready', () => res(window.FB.init(CFG.firebase.config)), { once: true }); document.head.appendChild(s); });
  return fbLoading;
}
const GOOGLE_SVG = '<svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>';
const googleBtn = () => (fbOn() ? `<div class="divider">or</div><button type="button" class="g-btn" id="gbtn">${GOOGLE_SVG} Continue with Google</button>` : '');

async function finishLogin(idToken, fullName) {
  const body = { idToken, fullName: fullName || undefined, ref: store.get('finzo_ref') || undefined, tgToken: store.get('finzo_tg') || undefined, initData: tg ? tg.initData : undefined };
  const r = await api('/auth/firebase', { method: 'POST', body });
  S.csrf = r.csrf; store.del('finzo_tg'); store.del('finzo_ref');
  await boot(); location.hash = '#/dashboard';
}
const R0 = { login: R.login, register: R.register, forgot: R.forgot }; const H0 = { login: H.login, register: H.register, forgot: H.forgot };

R.home = () => { setTimeout(() => { location.hash = '#/login'; }, 0); return ''; };
R.login = (a, q) => {
  if (!fbOn()) return R0.login(a, q);
  return authPage('Login', `${q && q.get('verified') ? '<p class="ok">Email verified. You can log in now.</p>' : ''}<form id="f">${field('email', 'Email', 'email', 'required autocomplete="email"')}${field('password', 'Password', 'password', 'required autocomplete="current-password"')}<div id="err" class="err"></div><div id="resend"></div><button>Login</button></form>${googleBtn()}<p><a href="#/forgot">Forgot password?</a> · <a href="#/register">Create account</a></p>`);
};
H.login = () => {
  if (!fbOn()) return H0.login();
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter || $('#f button'); btn.disabled = true; $('#err').textContent = '';
    try { await loadFirebase(); await finishLogin(await window.FB.signIn(val('email').trim(), val('password'))); }
    catch (x) { showErr(x); if (x.code === 'unverified') { $('#resend').innerHTML = '<button type="button" class="sec" id="rs">Send verification link again</button>'; $('#rs').onclick = async () => { try { await window.FB.resend(); $('#err').className = 'ok'; $('#err').textContent = 'A new verification link was sent.'; } catch (y) { showErr(y); } }; } }
    finally { btn.disabled = false; }
  };
  const g = $('#gbtn'); if (g) g.onclick = async () => { try { await loadFirebase(); await finishLogin(await window.FB.google()); } catch (x) { showErr(x); } };
};
R.register = (a, q) => {
  if (!fbOn()) return R0.register(a, q);
  return authPage('Create account', `${store.get('finzo_tg') ? '<p class="ok">Your Telegram will be linked automatically.</p>' : ''}<form id="f">${field('fullName', 'Full name', 'text', 'required')}${field('email', 'Email', 'email', 'required')}${field('password', 'Password', 'password', 'required minlength=8')}${field('confirmPassword', 'Confirm password', 'password', 'required')}<label><input type="checkbox" id="agree" style="width:auto;margin-right:6px">I agree to the <a href="/legal/terms" target="_blank">Terms</a> and <a href="/legal/privacy" target="_blank">Privacy Policy</a></label><div id="err" class="err"></div><button>Create account</button></form>${googleBtn()}<p>Already registered? <a href="#/login">Login</a></p>`);
};
H.register = () => {
  if (!fbOn()) return H0.register();
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter || $('#f button'); btn.disabled = true; $('#err').textContent = '';
    try {
      if (!$('#agree').checked) throw new Error('Please accept the Terms and Privacy Policy');
      if (val('password') !== val('confirmPassword')) throw new Error('Passwords do not match');
      if (val('password').length < 8) throw new Error('Password must be at least 8 characters');
      await loadFirebase(); await window.FB.signUp(val('fullName').trim(), val('email').trim(), val('password'));
      store.set('finzo_name', val('fullName').trim());
      $('#f').innerHTML = `<div class="ok"><b>Verification link sent</b><p>We emailed a link to <b>${esc(val('email'))}</b>. Open it, then come back and log in. Check your spam folder if you do not see it.</p><a class="btn" href="#/login">Go to login</a></div>`;
    } catch (x) { showErr(x); btn.disabled = false; }
  };
  const g = $('#gbtn'); if (g) g.onclick = async () => { try { if (!$('#agree').checked) throw new Error('Please accept the Terms and Privacy Policy first'); await loadFirebase(); await finishLogin(await window.FB.google()); } catch (x) { showErr(x); } };
};
R.forgot = () => (fbOn() ? authPage('Forgot password', `<form id="f">${field('email', 'Email', 'email', 'required')}<div id="err" class="err"></div><button>Send reset link</button></form><p><a href="#/login">Back to login</a></p>`) : R0.forgot());
H.forgot = () => {
  if (!fbOn()) return H0.forgot();
  $('#f').onsubmit = async (e) => { e.preventDefault(); try { await loadFirebase(); await window.FB.reset(val('email').trim()); $('#err').className = 'ok'; $('#err').textContent = 'If that email is registered, a reset link is on its way.'; } catch (x) { showErr(x); } };
};
R.privacy = () => { location.href = '/legal/privacy'; return ''; };
R.terms = () => { location.href = '/legal/terms'; return ''; };
P.legal = async () => { const r = await fetch('/api/public/legal').then((x) => x.json()); return `<h1>Legal & policies</h1><div class="grid">${r.map((p) => `<a class="card" target="_blank" rel="noopener" href="/legal/${esc(p.slug)}"><b>${esc(p.title)}</b><br><small>${esc((p.summary || '').replace(/\{\{SITE\}\}/g, CFG.brand.name))}</small></a>`).join('')}</div>`; };

// ---------- Telegram: automatic linking ----------
async function autoLinkTelegram() {
  if (!S.user) return;
  const t = store.get('finzo_tg');
  if (t) { try { const r = await api('/auth/telegram/claim', { method: 'POST', body: { token: t } }); if (r.linked) S.telegram = { linked: true }; } catch { /* token expired */ } store.del('finzo_tg'); }
  if (tg && !S.telegram) { try { await api('/auth/telegram/link', { method: 'POST', body: { initData: tg.initData } }); S.telegram = { linked: true }; } catch { /* already linked elsewhere */ } }
}
const dash0 = P.dashboard;
P.dashboard = async (...a) => {
  const html = await dash0(...a);
  const card = !S.telegram && !tg && CFG.telegram.seller ? `<div class="card tgcard"><b>Connect Telegram in one tap</b><p>Get notifications and use the bots with this account. No code needed.</p><button id="tgconnect">Connect Telegram</button></div>` : '';
  return html.replace('<h1>Dashboard</h1>', '<h1>Dashboard</h1>' + card);
};
function bindDashboard() {
  const b = $('#tgconnect'); if (!b) return;
  b.onclick = async () => { try { const r = await api('/auth/telegram/link-url', { method: 'POST' }); window.open(r.url, '_blank', 'noopener'); } catch (e) { alert(e.message); } };
}

// ---------- sell form (fields are managed by the admin) ----------
let XS = null;
P.sell = async () => {
  const [cats, ex, sv, fields] = await Promise.all([api('/categories'), api('/examples'), api('/surname-video'), fetch('/api/public/listing-fields').then((r) => r.json())]);
  // No service/category step before the screenshot: the first open category is used and can be changed on the price step.
  const steps = [...fields.map((f) => ({ t: 'field', f })), { t: 'price' }, { t: 'preview' }];
  XS = { cats, ex, sv, fields, steps, i: 0, v: { category: cats[0] ? cats[0].category_code : '' }, extra: {}, shot: null, promptDismissed: false };
  return `<h1>Sell a service</h1><div class="card"><div id="prog"></div></div><div class="card" id="wiz"></div><div id="modal"></div>`;
};
P.sell.bind = () => {
  const w = XS; const isImg = (u) => /\.(png|jpe?g|webp)(\?|$)/i.test(u || '');
  const err = (m) => { const e = $('#err'); if (e) e.textContent = m || ''; };
  const NAME = /^[\p{L}][\p{L}\p{M}\s.'-]{0,59}$/u; const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const nav = (next = 'Next') => `<div id="err" class="err"></div><div class="row"><button type="button" class="sec" id="back" ${w.i === 0 ? 'disabled' : ''}>Back</button><button type="button" id="next">${next}</button></div>`;
  const go = (n) => { w.i = n; render(); };
  const setMain = (text, fn) => { if (!tg) return; if (window.__mainFn) tg.MainButton.offClick(window.__mainFn); window.__mainFn = fn; tg.MainButton.setText(text); tg.MainButton.onClick(fn); tg.MainButton.show(); };
  const bindNav = (onNext, label) => { $('#back').onclick = () => go(w.i - 1); $('#next').onclick = onNext; setMain(label || 'Next', onNext); };
  const openVideo = () => {
    const sv = w.sv; if (!sv) { alert('The tutorial video has not been added yet.'); return; }
    $('#modal').innerHTML = `<div class="modal"><div class="card"><h2>${esc(sv.title)}</h2>${sv.type === 'video' ? `<video controls playsinline style="width:100%" src="${esc(sv.video_url)}" ${sv.thumbnail_url ? `poster="${esc(sv.thumbnail_url)}"` : ''}></video>` : `<p><a target="_blank" rel="noopener" href="${esc(sv.video_url)}">Open video</a></p>`}${sv.explanation ? `<p>${esc(sv.explanation)}</p>` : ''}<button id="mc">Close</button></div></div>`;
    $('#mc').onclick = () => { $('#modal').innerHTML = ''; };
  };
  const checkQuote = async () => { try { w.quote = await api(`/quote?category=${encodeURIComponent(w.v.category)}&date=${encodeURIComponent(w.v.service_date || '')}`); } catch (e) { return e.message; } return w.quote.eligible ? null : 'Not eligible: ' + w.quote.reason; };

  async function render() {
    const s = w.steps[w.i];
    $('#prog').innerHTML = `<b>Step ${w.i + 1} of ${w.steps.length}: ${esc(s.t === 'field' ? s.f.label : s.t === 'price' ? 'Price' : 'Preview')}</b><progress value="${w.i + 1}" max="${w.steps.length}" style="width:100%"></progress>`;
    const box = $('#wiz');
    if (s.t === 'category') {
      box.innerHTML = `<h2>Choose a category</h2><p>${esc(w.ex.instructions || '')}</p>${w.ex.examples.map((e) => `<div class="card"><b>Example: ${esc(e.title)}</b><p>${esc(e.body || '')}</p>${isImg(e.media_url) ? `<img style="max-width:100%;border-radius:10px" src="${esc(e.media_url)}" alt="Example">` : (e.media_url ? `<a target="_blank" rel="noopener" href="${esc(e.media_url)}">View example</a>` : '')}</div>`).join('')}<label>Category</label><select id="category">${w.cats.map((c) => `<option value="${esc(c.category_code)}" ${w.v.category === c.category_code ? 'selected' : ''}>${esc(c.category_name)}</option>`).join('')}</select>${nav()}`;
      bindNav(() => { if (!w.cats.length) return err('No categories are open right now'); w.v.category = val('category'); go(w.i + 1); });
    } else if (s.t === 'field') {
      const f = s.f; const key = f.field_key; const cur = key === 'service_date' ? w.v.service_date : (key === 'screenshot' ? '' : (f.system ? w.v[key] : w.extra[key])) || '';
      const help = f.help_text ? `<p>${esc(f.help_text)}</p>` : ''; const opt = f.required ? '' : '<p><small>Optional</small></p>';
      let input;
      if (f.field_type === 'image') input = `${(w.ex.examples || []).map((e) => `<div class="card"><b>Example: ${esc(e.title)}</b><p>${esc(e.body || '')}</p>${isImg(e.media_url) ? `<img style="max-width:100%;border-radius:10px" src="${esc(e.media_url)}" alt="Example">` : (e.media_url ? `<a target="_blank" rel="noopener" href="${esc(e.media_url)}">View example</a>` : '')}</div>`).join('')}<label>${esc(f.label)} (PNG/JPEG/WebP, max 5 MB)</label><input id="fld" type="file" accept="image/png,image/jpeg,image/webp">${w.shot ? `<p>Selected: ${esc(w.shot.name)}</p>` : ''}`;
      else if (f.field_type === 'textarea') input = `<label>${esc(f.label)}</label><textarea id="fld" rows="3" maxlength="1000" placeholder="${esc(f.placeholder || '')}">${esc(cur)}</textarea>`;
      else if (f.field_type === 'select') input = `<label>${esc(f.label)}</label><select id="fld"><option value="">Choose…</option>${(f.options || []).map((o) => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
      else input = field('fld', esc(f.label), f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : f.field_type === 'email' ? 'email' : 'text', `value="${esc(cur)}" placeholder="${esc(f.placeholder || '')}" maxlength=200`);
      box.innerHTML = `<h2>${esc(f.label)}</h2>${help}${opt}${key === 'surname' ? '<div class="row"><button type="button" class="sec" id="howsur">How to Find Your Surname?</button></div><div id="sprompt"></div>' : ''}${input}${nav()}`;
      if (key === 'surname') {
        $('#howsur').onclick = openVideo;
        $('#fld').onfocus = () => { if (w.promptDismissed || !w.sv) return; $('#sprompt').innerHTML = `<div class="card" style="border-color:var(--g)">Not sure where to find your surname? <button type="button" id="watch">Watch video</button> <button type="button" class="sec" id="dismiss">Dismiss</button></div>`; $('#watch').onclick = openVideo; $('#dismiss').onclick = () => { w.promptDismissed = true; $('#sprompt').innerHTML = ''; }; };
      }
      bindNav(async () => {
        const el = $('#fld'); let v = f.field_type === 'image' ? '' : String(el.value || '').trim();
        if (f.field_type === 'image') {
          const file = el.files[0] || w.shot;
          if (!file) { if (f.required) return err('Select one screenshot'); go(w.i + 1); return; }
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return err('Only PNG, JPEG or WebP'); if (file.size > 5 * 1048576) return err('Screenshot must be under 5 MB');
          w.shot = file; return go(w.i + 1);
        }
        if (!v) { if (f.required) return err(`${f.label} is required`); } else {
          if ((key === 'email' || f.field_type === 'email') && !MAIL.test(v)) return err('Enter a valid email address');
          if ((key === 'first_name' || key === 'surname') && !NAME.test(v)) return err(`Enter a valid ${f.label.toLowerCase()}`);
          if (f.field_type === 'number' && !Number.isFinite(Number(v))) return err('Enter a number');
        }
        if (f.system) w.v[key] = v; else w.extra[key] = v;
        if (key === 'service_date') { const m = await checkQuote(); if (m) return err(m); }
        go(w.i + 1);
      });
    } else if (s.t === 'price') {
      const m = await checkQuote(); if (m) { box.innerHTML = `<div class="err">${esc(m)}</div>${nav()}`; bindNav(() => {}); return; }
      const catSel = w.cats.length > 1 ? `<label>Category</label><select id="category">${w.cats.map((c) => `<option value="${esc(c.category_code)}" ${w.v.category === c.category_code ? 'selected' : ''}>${esc(c.category_name)}</option>`).join('')}</select>` : '';
      box.innerHTML = `${catSel}<h2>Calculated price</h2><p style="font-size:1.6rem"><b>${money(w.quote.price)}</b></p><p>${w.quote.snapshot.promo_applied ? 'Promotional pricing applied. ' : ''}Calculated from the current pricing rules. GST (if any) applies when you withdraw.</p>${nav()}`;
      const cs = $('#category'); if (cs) cs.onchange = () => { w.v.category = cs.value; render(); };
      bindNav(() => go(w.i + 1));
    } else {
      const rows = [['Category', w.v.category], ...w.fields.filter((f) => f.field_type !== 'image').map((f) => [f.label, (f.system ? w.v[f.field_key] : w.extra[f.field_key]) || '-']), ['Screenshot', w.shot ? w.shot.name : 'none']];
      box.innerHTML = `<h2>Preview</h2>${rows.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}<div class="kv"><span>Price</span><span>${money(w.quote.price)}</span></div>${(w.quote.snapshot.eligibility_rules || []).length ? `<p><b>Eligibility rules</b></p><ul>${w.quote.snapshot.eligibility_rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}<div id="err" class="err"></div><div class="row"><button type="button" class="sec" id="back">Edit</button><button type="button" class="sec" id="cancel">Cancel</button><button type="button" id="next">Confirm Submission</button></div>`;
      $('#back').onclick = () => go(w.i - 1); $('#cancel').onclick = () => { location.hash = '#/dashboard'; };
      const submit = async () => {
        $('#next').disabled = true;
        try {
          const fd = new FormData(); fd.append('category', w.v.category); fd.append('email', w.v.email || ''); fd.append('firstName', w.v.first_name || ''); fd.append('surname', w.v.surname || ''); fd.append('serviceDate', w.v.service_date || ''); fd.append('extra', JSON.stringify(w.extra)); if (w.shot) fd.append('screenshot', w.shot);
          const r = await api('/listings', { method: 'POST', body: fd }); location.hash = '#/listing/' + r.id;
        } catch (e) { $('#next').disabled = false; err(e.message); }
      };
      $('#next').onclick = submit; setMain('Confirm Submission', submit);
    }
  }
  render();
};

// ---------- payout / withdrawals (GST aware) ----------
P.payout = async () => {
  const [a, s, w] = await Promise.all([api('/payout-accounts'), api('/withdrawal-settings'), api('/wallet')]);
  const ok = a.filter((x) => (s.methods || []).includes(x.method));
  return `<h1>Payout</h1><div class="card"><h2>Withdraw</h2><p>Available ${money(w.available)} · Min ${money(s.min)} · Max ${money(s.max)} · Platform fee ${money(s.platform_fee_flat)}${s.platform_fee_percent ? ` + ${s.platform_fee_percent}%` : ''} · RBI fee ${money(s.rbi_fee_flat)}${s.rbi_fee_percent ? ` + ${s.rbi_fee_percent}%` : ''}${s.gst_percent ? ` · GST ${s.gst_percent}%` : ''} · Processing: ${esc(s.processing_time || '')}</p>
  <label>Payout account</label><select id="acct">${ok.map((x) => `<option value="${x.id}">${esc(x.masked)} (${esc(x.holder_name)})</option>`).join('')}</select>${field('amount', 'Amount', 'number', 'min=1 step=0.01')}<div id="brk" class="card" style="display:none"></div><div id="err" class="err"></div><button id="wd" ${ok.length ? '' : 'disabled'}>Request withdrawal</button>${ok.length ? '' : '<p>Add a payout account with an enabled method below.</p>'}</div>
  <form id="af" class="card"><h2>Add payout account</h2><select id="method">${(s.methods || []).includes('upi') ? '<option value="upi">UPI</option>' : ''}${(s.methods || []).includes('bank') ? '<option value="bank">Bank transfer</option>' : ''}</select>${field('holderName', 'Account holder name')}<div id="upiF">${field('upi', 'UPI ID')}<div class="row"><button type="button" class="sec" id="upiv">Check UPI ID</button></div><div id="upires"></div></div><div id="bankF" style="display:none">${field('bankName', 'Bank name')}${field('accountNumber', 'Account number')}${field('ifsc', 'IFSC')}</div><div id="err2" class="err"></div><button>Save account</button></form>
  <div class="card"><h2>Saved</h2>${a.map((x) => `<div class="row">${esc(x.masked)} · ${esc(x.holder_name)}${x.verified_name ? ` · verified name: ${esc(x.verified_name)}` : ''} <button class="sec del" data-id="${x.id}">Remove</button></div>`).join('') || 'None'}</div>`;
};
P.payout.bind = async () => {
  const idem = crypto.randomUUID(); const s = await api('/withdrawal-settings');
  const m = $('#method'); const sync = () => { $('#upiF').style.display = m.value === 'upi' ? '' : 'none'; $('#bankF').style.display = m.value === 'bank' ? '' : 'none'; }; m.onchange = sync; sync();
  $('#amount').oninput = () => {
    const a = Number($('#amount').value); const box = $('#brk'); if (!(a > 0)) { box.style.display = 'none'; return; }
    const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100; const pc = (x, p) => r2(x * (p || 0) / 100);
    const plat = r2(Number(s.platform_fee_flat || 0) + pc(a, s.platform_fee_percent)); const rbi = r2(Number(s.rbi_fee_flat || 0) + pc(a, s.rbi_fee_percent)); const gst = pc(a, s.gst_percent); const net = r2(a - plat - rbi - gst);
    box.style.display = ''; box.innerHTML = `<div class="kv"><span>Amount</span><span>${money(a)}</span></div><div class="kv"><span>Platform fee</span><span>- ${money(plat)}</span></div><div class="kv"><span>RBI fee</span><span>- ${money(rbi)}</span></div><div class="kv"><span>GST ${s.gst_percent || 0}%</span><span>- ${money(gst)}</span></div><div class="kv"><b>You receive</b><b>${money(net)}</b></div>`;
  };
  $('#upiv').onclick = async () => {
    const box = $('#upires'); box.textContent = 'Checking...';
    try { const r = await api('/payout/verify-upi', { method: 'POST', body: { upi: val('upi') } }); box.innerHTML = r.valid ? (r.name ? `<p class="ok">Valid UPI ID. Account name: <b>${esc(r.name)}</b></p>` : `<p>${esc(r.reason || 'Format is valid.')}</p>`) : `<p class="err">${esc(r.reason || 'Invalid UPI ID')}</p>`; } catch (x) { box.innerHTML = `<p class="err">${esc(x.message)}</p>`; }
  };
  $('#wd').onclick = async (e) => { e.target.disabled = true; try { await api('/withdrawals', { method: 'POST', idem, body: { bankAccountId: val('acct'), amount: val('amount') } }); if (window.flash) window.flash('success', 'Withdrawal requested'); location.hash = '#/withdrawals'; } catch (x) { e.target.disabled = false; showErr(x); } };
  $('#af').onsubmit = async (e) => { e.preventDefault(); try { await api('/payout-accounts', { method: 'POST', body: { method: val('method'), holderName: val('holderName'), upi: val('upi'), bankName: val('bankName'), accountNumber: val('accountNumber'), ifsc: val('ifsc') } }); route(); } catch (x) { $('#err2').textContent = x.message; } };
  document.querySelectorAll('.del').forEach((b) => { b.onclick = async () => { try { await api('/payout-accounts/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { alert(x.message); } }; });
};
P.withdrawals = async () => {
  const r = await api('/withdrawals');
  return '<h1>Withdrawal history</h1>' + tbl(['Order ID', 'Amount', 'You receive', 'To', 'Status', 'Reason / Ref', 'Date', 'Proof'], r.map((w) => `<tr><td><span class="code">${esc(w.order_id || w.withdrawal_code)}</span></td><td>${money(w.amount)}</td><td>${w.net_amount ? money(w.net_amount) : '-'}</td><td>${esc(w.masked)}</td><td>${badge(w.status)}</td><td>${esc(w.rejection_reason || w.payment_reference || '')}${w.proof_url ? `<br><a href="${esc(w.proof_url)}" target="_blank" rel="noopener">View admin screenshot</a>` : ''}</td><td>${date(w.paid_at || w.created_at)}</td><td>${w.has_proof ? `<button class="sec proof" data-c="${esc(w.withdrawal_code)}">View</button>` : ''}</td></tr>`));
};
P.withdrawals.bind = () => document.querySelectorAll('.proof').forEach((b) => {
  b.onclick = () => { $('#root').insertAdjacentHTML('beforeend', `<div class="modal" id="pm"><div class="card"><h2>Payment screenshot</h2><p><small>Only you can see this.</small></p><img style="max-width:100%;border-radius:10px" src="/api/withdrawals/${encodeURIComponent(b.dataset.c)}/proof" alt="Payment screenshot"><br><button id="pc">Close</button></div></div>`); $('#pc').onclick = () => $('#pm').remove(); };
});

// ---------- gift cards ----------
P.giftcards = async () => {
  const [c, orders] = await Promise.all([api('/gift-cards'), api('/gift-card-orders')]);
  window.__gc = c;
  return `<h1>Gift Cards</h1><div class="card"><b>Your balance: ${money(c.balance)}</b>${c.gst_percent ? ` · GST ${c.gst_percent}% is added to the price` : ''}<br><small>You can only buy what your balance covers.</small></div>
  <div class="gc">${c.cards.map((g) => `<div class="card">${g.image_url ? `<img src="${esc(g.image_url)}" alt="${esc(g.brand)}">` : '<img alt="">'}<h2>${esc(g.brand)} ${esc(g.name)}</h2><p>${esc(g.description || '')}</p><p><b>${money(g.price)}</b> <small>(${money(g.unit_total)} with GST)</small></p>${g.in_stock && g.max_quantity > 0 ? `<label>Quantity (max ${g.max_quantity})</label><input type="number" min="1" max="${g.max_quantity}" value="1" class="gq" data-id="${g.id}"><div class="gsum" data-id="${g.id}"></div><button class="gbuy" data-id="${g.id}">Buy</button>` : `<p class="err">${g.in_stock ? 'Balance too low' : 'Out of stock'}</p>`}</div>`).join('') || '<div class="card">No gift cards available yet.</div>'}</div>
  <h2>My gift card orders</h2>` + tbl(['Order', 'Card', 'Qty', 'Total', 'Status', 'Code(s)'], orders.map((o) => `<tr><td>${esc(o.order_code)}</td><td>${esc(o.card_name)}</td><td>${o.quantity}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td><td>${o.codes ? o.codes.map((x) => `<span class="code">${esc(x)}</span>`).join('<br>') : (o.status === 'pending' ? 'Being prepared' : '')}</td></tr>`));
};
P.giftcards.bind = () => {
  const sum = async (id) => {
    const q = Number(document.querySelector(`.gq[data-id="${id}"]`).value); const box = document.querySelector(`.gsum[data-id="${id}"]`);
    try { const r = await api(`/gift-cards/quote?card=${id}&quantity=${q}`); box.innerHTML = `<div class="kv"><span>Subtotal</span><span>${money(r.subtotal)}</span></div>${r.provider_fee ? `<div class="kv"><span>Provider fee ${r.provider_fee_percent}%</span><span>${money(r.provider_fee)}</span></div>` : ''}<div class="kv"><span>GST ${r.gst_percent}%</span><span>${money(r.gst_amount)}</span></div><div class="kv"><span>Total</span><span>${money(r.total)}</span></div>`; } catch (e) { box.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  };
  document.querySelectorAll('.gq').forEach((i) => { i.oninput = () => sum(i.dataset.id); sum(i.dataset.id); });
  document.querySelectorAll('.gbuy').forEach((b) => { b.onclick = async () => {
    const q = Number(document.querySelector(`.gq[data-id="${b.dataset.id}"]`).value);
    if (!confirm(`Buy ${q} gift card(s)? The total will be deducted from your balance.`)) return;
    b.disabled = true; try { await api(`/gift-cards/${b.dataset.id}/buy`, { method: 'POST', idem: crypto.randomUUID(), body: { quantity: q } }); route(); } catch (e) { b.disabled = false; alert(e.message); }
  }; });
};

// ---------- live chat ----------
let chatTimer = null;
P.chat = async () => `<h1>Live Chat</h1><div class="card"><div id="presence"></div><div class="chat" id="chatbox"></div><form id="cf" class="row" style="margin-top:10px"><input id="cmsg" placeholder="Type your message…" autocomplete="off" style="flex:1;margin:0" maxlength="4000"><button>Send</button></form><div id="err" class="err"></div><p><small>If nobody is online your message is saved and you will get a notification when an admin replies.</small></p></div>`;
P.chat.bind = () => {
  const box = $('#chatbox');
  const load = async () => {
    if (parseHash().page !== 'chat') { clearInterval(chatTimer); chatTimer = null; return; }
    try {
      const r = await api('/chat'); $('#presence').innerHTML = `<span class="dot ${r.admin_online ? 'on' : 'off'}"></span>${r.admin_online ? 'Support is online' : 'Support is offline — we will reply as soon as possible'}`;
      const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      box.innerHTML = r.messages.map((m) => `<div class="m ${m.sender === 'user' ? 'me' : ''}">${esc(m.body)}<small>${new Date(m.created_at).toLocaleString()}</small></div>`).join('') || '<small>Say hello </small>';
      if (atEnd) box.scrollTop = box.scrollHeight;
    } catch (e) { $('#err').textContent = e.message; }
  };
  load(); clearInterval(chatTimer); chatTimer = setInterval(load, 5000);
  $('#cf').onsubmit = async (e) => { e.preventDefault(); const v = $('#cmsg').value.trim(); if (!v) return; $('#cmsg').value = ''; try { await api('/chat', { method: 'POST', body: { body: v } }); await load(); box.scrollTop = box.scrollHeight; } catch (x) { $('#err').textContent = x.message; } };
};

// ---------- announcement popups (once per fresh visit) ----------
async function showBanners() {
  if (store.sget('bn_done')) return; store.sset('bn_done', '1');
  let list = []; try { list = await fetch('/api/public/banners', { cache: 'no-store' }).then((r) => r.json()); } catch { return; }
  for (const b of list) await showBanner(b);
}
function showBanner(b, preview = false) {
  return new Promise((resolve) => {
    const el = document.createElement('div'); el.className = 'bn-wrap'; let left = b.seconds || 60; const total = left; let timer = null;
    const link = b.link_url && (/^https?:\/\//i.test(b.link_url) || b.link_url.startsWith('/')) ? b.link_url : null;
    el.innerHTML = `<div class="bn" role="dialog" aria-modal="true"><span class="cnt"></span>${b.image_url ? `<img src="${esc(b.image_url)}" alt="">` : ''}<div class="bar"><i></i></div><div class="bd"><h2>${esc(b.title)}</h2>${b.body ? `<p>${esc(b.body).replace(/\n/g, '<br>')}</p>` : ''}${b.audio_url ? '<audio id="bnaud" preload="auto"></audio><button type="button" class="sec" id="bnplay" style="display:none">Play voice</button>' : ''}<div class="acts">${link ? `<a class="btn" id="bngo" target="_blank" rel="noopener" href="${esc(link)}">${esc(b.button_text || 'Open')}</a>` : ''}${b.skippable !== false ? '<button type="button" class="sec" id="bnskip">Skip</button>' : ''}</div></div></div>`;
    document.body.appendChild(el);
    const close = () => { clearInterval(timer); const a = el.querySelector('audio'); if (a) a.pause(); el.remove(); resolve(); };
    const tick = () => { el.querySelector('.cnt').textContent = `${left}s`; el.querySelector('.bar i').style.width = `${(left / total) * 100}%`; if (left <= 0) close(); left -= 1; };
    tick(); timer = setInterval(tick, 1000);
    const skip = el.querySelector('#bnskip'); if (skip) skip.onclick = close;
    const go = el.querySelector('#bngo'); if (go) go.onclick = () => setTimeout(close, 50);
    if (b.audio_url) { const a = el.querySelector('#bnaud'); a.src = b.audio_url; const btn = el.querySelector('#bnplay'); btn.onclick = () => { a.play(); btn.style.display = 'none'; }; a.play().catch(() => { btn.style.display = ''; }); }
    playSound('banner');
  });
}
window.showBanner = showBanner;

// ---------- hook into the router ----------
const _route = route;
route = async function () { // eslint-disable-line no-global-assign
  await cfgReady; filterMenu();
  const { page } = parseHash();
  if (CFG.maintenance && S.user) { /* server returns 503 messages itself */ }
  await _route();
  applyBrand();
  if (page === 'dashboard') bindDashboard();
  if (!route.__once) { route.__once = true; await autoLinkTelegram(); if (S.user) { showBanners(); hookSocket(); } }
};
let sockHooked = false;
function hookSocket() {
  if (sockHooked || typeof socket === 'undefined' || !socket) return; sockHooked = true;
  socket.on('notification', (n) => { playSound(/approved/i.test(n.title) ? 'listing_approved' : /reject/i.test(n.title) ? 'listing_rejected' : /withdrawal paid/i.test(n.title) ? 'withdrawal_paid' : /reply/i.test(n.title) ? 'chat_reply' : 'notification'); });
  socket.on('ticket:update', () => { if (parseHash().page === 'chat') { /* the chat poller refreshes within 5s */ } });
}
const _boot = boot;
boot = async function () { await _boot(); hookSocket(); }; // eslint-disable-line no-global-assign
