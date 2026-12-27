// 1.9: redesigned sign-in pages (split layout) and the optional phone OTP step (Firebase SMS), switched on by the admin.
(() => {
  const nm = () => (window.CFG && CFG.brand && CFG.brand.name) || 'ZOVO Seller';
  const logo = () => (window.CFG && CFG.brand && CFG.brand.logo) || '/assets/logo.svg';
  const CARDS = ['amazon-pay', 'flipkart', 'swiggy', 'netflix', 'myntra', 'zomato'];
  const art = () => `<aside class="au-art" aria-hidden="true"><div class="au-orb o1"></div><div class="au-orb o2"></div>
    <a class="au-logo" href="/"><img src="${logo()}" width="44" height="44" alt=""><span>${nm()}</span></a>
    <h2>Sell. Withdraw.<br><em>Get paid your way.</em></h2><p>Bank, UPI or Gift Card. Instant pricing, verified payouts and support that answers without a login.</p>
    <div class="au-stack">${CARDS.map((c, i) => `<img class="au-gc g${i}" src="/gift-card-images/${c}.png" width="300" height="100" alt="" loading="lazy">`).join('')}</div>
    <ul class="au-pts"><li><i></i>325+ gift card brands</li><li><i></i>Codes and payout details stored encrypted</li><li><i></i>We never ask for passwords or OTPs</li></ul>
    <div class="au-by"><span>&#127470;&#127475; Made in India</span><span>Presented by <b>Clickdev Inc.</b></span></div></aside>`;
  window.authPage = function authPage(title, body) {
    const login = /^login$/i.test(title); const reg = /^create account$/i.test(title);
    return `<div class="au19">${art()}<section class="au-form"><div class="au-top"><a href="/" class="au-back">&larr; Home</a><a href="/help-center">Help</a><a href="#" data-open-chat="live" class="au-chat">Live chat</a></div>
      <div class="au-card"><a class="au-mlogo" href="/"><img src="${logo()}" width="40" height="40" alt=""><span>${nm()}</span></a>
      ${(login || reg) ? `<div class="au-tabs"><a href="#/login" class="${login ? 'on' : ''}">Login</a><a href="#/register" class="${reg ? 'on' : ''}">Register</a></div>` : ''}
      <h1>${title}</h1><div class="au-body">${body}</div><div id="recaptcha-box"></div></div>
      <p class="au-fine">By continuing you agree to our <a href="/terms-and-conditions" target="_blank">Terms</a> and <a href="/privacy-policy" target="_blank">Privacy Policy</a>.</p></section></div>`;
  };
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-open-chat]'); if (a) { e.preventDefault(); if (window.zovoChat) window.zovoChat.open('live'); } });

  const phone = (v) => { const d = String(v || '').replace(/[^\d+]/g, ''); if (/^\+\d{8,15}$/.test(d)) return d; if (/^\d{10}$/.test(d)) return '+91' + d; if (/^0\d{10}$/.test(d)) return '+91' + d.slice(1); if (/^91\d{10}$/.test(d)) return '+' + d; return null; };
  function phoneStep(fullName) {
    const box = document.querySelector('.au-card .au-body') || document.querySelector('.auth .card');
    const h = document.querySelector('.au-card h1'); if (h) h.textContent = 'Verify your phone';
    const tabs = document.querySelector('.au-tabs'); if (tabs) tabs.style.display = 'none';
    box.innerHTML = `<p class="au-lead">For your safety we need to verify your mobile number. We will send a 6-digit code by SMS.</p>
      <form id="pf"><label for="pnum">Mobile number</label><div class="au-ph"><span>+91</span><input id="pnum" type="tel" inputmode="numeric" placeholder="98765 43210" autocomplete="tel-national" required></div><div id="perr" class="err"></div><button id="psend">Send code</button></form>
      <form id="cf" style="display:none"><label for="pcode">6-digit code</label><input id="pcode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="123456" required><div id="cerr" class="err"></div><button id="pok">Verify and continue</button><button type="button" class="sec" id="presend" disabled>Resend code</button></form>`;
    const $ = (s) => document.querySelector(s); let cool = null;
    const startCool = () => { let t = 30; const b = $('#presend'); b.disabled = true; clearInterval(cool); cool = setInterval(() => { t--; b.textContent = t > 0 ? `Resend code in ${t}s` : 'Resend code'; if (t <= 0) { clearInterval(cool); b.disabled = false; } }, 1000); b.textContent = 'Resend code in 30s'; };
    const send = async () => {
      const n = phone($('#pnum').value.trim().startsWith('+') ? $('#pnum').value : $('#pnum').value); const full = n || phone('+91' + $('#pnum').value.replace(/\D/g, ''));
      if (!full) { $('#perr').textContent = 'Enter a valid mobile number'; return false; }
      $('#perr').textContent = ''; $('#psend').disabled = true;
      try { await window.FB.phoneSend(full, 'recaptcha-box'); $('#pf').style.display = 'none'; $('#cf').style.display = ''; $('#pcode').focus(); startCool(); return true; }
      catch (x) { $('#perr').textContent = x.message; $('#psend').disabled = false; return false; }
    };
    $('#pf').onsubmit = (e) => { e.preventDefault(); send(); };
    $('#presend').onclick = async () => { const ok = await send(); if (ok) { $('#cerr').className = 'ok'; $('#cerr').textContent = 'A new code was sent.'; } };
    $('#cf').onsubmit = async (e) => {
      e.preventDefault(); $('#pok').disabled = true; $('#cerr').className = 'err'; $('#cerr').textContent = '';
      try { const tok = await window.FB.phoneConfirm($('#pcode').value); await window.finishLogin(tok, fullName); }
      catch (x) { $('#cerr').textContent = x.message; $('#pok').disabled = false; }
    };
  }
  // Replaces finishLogin: signs the Firebase session out when done, and starts the phone step when the server asks for it.
  window.finishLogin = async function finishLogin(idToken, fullName) {
    const body = { idToken, fullName: fullName || undefined, ref: store.get('finzo_ref') || undefined, tgToken: store.get('finzo_tg') || undefined, initData: window.tg ? window.tg.initData : undefined };
    let r;
    try { r = await api('/auth/firebase', { method: 'POST', body }); }
    catch (e) { if (e.data && e.data.code === 'phone_required') { phoneStep(fullName); return; } try { await window.FB.out(); } catch { /* ignore */ } throw e; }
    try { await window.FB.out(); } catch { /* ignore */ }
    S.csrf = r.csrf; store.del('finzo_tg'); store.del('finzo_ref');
    await boot(); location.hash = '#/dashboard';
  };
})();
