'use strict';
// Cookie notice shared by every public page (landing, app, legal and blog pages). Consent is stored under "finzo_cookie_consent".
(function () {
  var KEY = 'finzo_cookie_consent'; var memory = null;
  function read() {
    try { var v = localStorage.getItem(KEY); if (v) return v; } catch (e) { /* storage blocked */ }
    try { var m = document.cookie.match(/(?:^|; )finzo_cookie_consent=([^;]*)/); if (m) return decodeURIComponent(m[1]); } catch (e) { /* ignore */ }
    return memory;
  }
  function write(v) {
    memory = v; var ok = false;
    try { localStorage.setItem(KEY, v); ok = true; } catch (e) { /* storage blocked */ }
    try { document.cookie = KEY + '=' + encodeURIComponent(v) + '; max-age=31536000; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); ok = true; } catch (e) { /* ignore */ }
    return ok;
  }
  function accepted() { var v = read(); if (!v) { try { if (localStorage.getItem('cookie_ok') === '1') { write('accepted:legacy'); return true; } } catch (e) { /* ignore */ } } return Boolean(v); }
  function show() {
    if (document.getElementById('cookie') || accepted()) return;
    var el = document.createElement('div'); el.id = 'cookie'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cookie notice');
    el.innerHTML = '<p>We use only essential cookies to keep you signed in and secure. <a href="/legal/cookies">Learn more</a></p><button type="button" class="btn sm" id="cookie-ok">Got it</button>';
    el.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;max-width:560px;margin:0 auto;background:#0b1220;color:#e5e7eb;border-radius:16px;padding:14px 18px;display:flex;gap:14px;align-items:center;justify-content:space-between;z-index:2147483000;box-shadow:0 10px 30px rgba(0,0,0,.35);font:14px/1.4 system-ui,sans-serif;flex-wrap:wrap';
    el.querySelector('p').style.cssText = 'margin:0;flex:1 1 220px'; el.querySelector('a').style.color = '#6ee7b7';
    var b = el.querySelector('button'); b.style.cssText = 'cursor:pointer;border:0;border-radius:10px;padding:9px 18px;background:#10b981;color:#052e22;font-weight:700;font-size:14px';
    b.addEventListener('click', function () { write('accepted:' + new Date().toISOString()); el.parentNode && el.parentNode.removeChild(el); });
    document.body.appendChild(el);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
  window.finzoCookieConsent = { accepted: accepted };
})();
