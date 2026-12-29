// Support widget on every page: Live chat (works without login), AI assistant (when enabled) and quick help.
(() => {
  if (window.__zvChat) return; window.__zvChat = 1;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getJ = async (u, o, retried) => { const r = await fetch(u, { credentials: 'same-origin', ...(o || {}) }); if (r.status === 403 && !retried && o && o.method === 'POST') { try { const m = await (await fetch('/api/auth/me', { credentials: 'same-origin' })).json(); if (m.csrf) { o.headers = { ...(o.headers || {}), 'X-CSRF-Token': m.csrf }; return getJ(u, o, true); } } catch { /* ignore */ } } const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'Request failed'), { status: r.status }); return j; };
const ICO = { book: 'M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h11', compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.5 5.5-2 5-5 2 2-5z', coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5h5M9.5 14.5h5M12 7v10', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01', gift: 'M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-2 0-4-1-4-3s3-2 4 3zM12 8c2 0 4-1 4-3s-3-2-4 3z', chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5', bot: 'M5 8h14v10H5zM12 4v4M9 13h.01M15 13h.01', send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z', person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' };
  const ico = (n) => `<svg class="zi" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${ICO[n]}"/></svg>`;
  (async () => {
    let cfg; try { cfg = await getJ('/api/public/config'); } catch { return; }
    const live = cfg.livechat && cfg.livechat.enabled; const ai = cfg.ai && cfg.ai.enabled ? cfg.ai : null;
    if (!live && !ai) return;
    let csrf = null; let user = null; try { const m = await getJ('/api/auth/me'); user = m.user; csrf = m.csrf || null; } catch { /* guest */ }
    const name = (cfg.brand && cfg.brand.name) || 'Support'; const logo = (cfg.brand && cfg.brand.logo) || '/assets/logo.svg';
    const wa = cfg.livechat && cfg.livechat.whatsapp;
    const css = document.createElement('style');
    css.textContent = `
.zc-fab{position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:9990;width:62px;height:62px;border-radius:50%;border:0;cursor:pointer;background:linear-gradient(135deg,#34d399,#059669 55%,#0f766e);box-shadow:0 14px 34px #05966966,0 2px 0 #ffffff55 inset;display:grid;place-items:center;transition:.25s;padding:0}
.zc-fab:hover{transform:translateY(-3px) scale(1.04)}.zc-fab img{width:34px;height:34px;object-fit:contain;border-radius:50%;animation:zcb 3.4s ease-in-out infinite}.zc-fab svg{width:30px;height:30px}
.zc-fab:before{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid #34d399;animation:zcr 2.6s infinite}
.zc-badge{position:absolute;top:-2px;right:-2px;background:#f97316;color:#fff;border-radius:999px;min-width:20px;height:20px;font:700 11px/20px system-ui;text-align:center;padding:0 5px;border:2px solid #fff}
@keyframes zcr{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.55);opacity:0}}@keyframes zcb{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
.zc-tip{position:fixed;right:90px;bottom:34px;z-index:9989;background:#fff;color:#0f172a;font:600 13px system-ui;padding:9px 14px;border-radius:14px 14px 4px 14px;box-shadow:0 10px 30px #0003;animation:zcin .5s both;max-width:200px}
.zc-panel{position:fixed;right:18px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:9991;width:380px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 120px));background:#fff;border-radius:24px;box-shadow:0 30px 80px #0f172a55;display:none;flex-direction:column;overflow:hidden;font:14px/1.45 Inter,system-ui,sans-serif;color:#0f172a;border:1px solid #e2e8f0}
.zc-panel.open{display:flex;animation:zcin .3s both}@keyframes zcin{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}
.zc-head{background:radial-gradient(120% 140% at 0 0,#10b981,#047857 55%,#064e3b);color:#fff;padding:16px 16px 12px;position:relative}
.zc-head:after{content:"";position:absolute;right:-30px;top:-40px;width:130px;height:130px;border-radius:50%;background:#ffffff14}
.zc-top{display:flex;align-items:center;gap:10px;position:relative;z-index:1}.zc-top img{width:38px;height:38px;border-radius:12px;background:#fff;padding:3px}.zc-top b{font-size:15px;display:block}.zc-top small{opacity:.9;font-size:12px;display:flex;align-items:center;gap:6px}.zc-top small i{width:8px;height:8px;border-radius:50%;background:#86efac;box-shadow:0 0 0 0 #86efac;animation:zcp 2s infinite}
@keyframes zcp{70%{box-shadow:0 0 0 7px #86efac00}}.zc-x{margin-left:auto;background:#ffffff26;border:0;color:#fff;width:30px;height:30px;border-radius:10px;cursor:pointer;font-size:18px}
.zc-tabs{display:flex;gap:6px;margin-top:12px;position:relative;z-index:1}.zc-tabs button{flex:1;border:0;background:#ffffff1f;color:#fff;border-radius:12px;padding:8px 6px;font:600 12.5px system-ui;cursor:pointer;transition:.2s}.zc-tabs button.on{background:#fff;color:#047857}
.zc-body{flex:1;overflow:auto;padding:14px;background:linear-gradient(#f8fafc,#f1f5f9);display:flex;flex-direction:column;gap:8px}.zc-pane{display:none;flex:1;min-height:0;flex-direction:column}.zc-pane.on{display:flex}
.zc-m{max-width:84%;padding:9px 13px;border-radius:16px;word-wrap:break-word;white-space:pre-wrap;animation:zcin .25s both;font-size:14px}.zc-m.me{align-self:flex-end;background:linear-gradient(135deg,#10b981,#059669);color:#fff;border-bottom-right-radius:5px}.zc-m.bot{align-self:flex-start;background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:5px}.zc-m.sys{align-self:center;background:#ecfdf5;color:#065f46;font-size:12.5px;text-align:center;max-width:94%}
.zc-m small{display:block;opacity:.6;font-size:10.5px;margin-top:3px}.zc-dots span{display:inline-block;width:6px;height:6px;background:#94a3b8;border-radius:50%;margin:0 2px;animation:zcd 1.2s infinite}.zc-dots span:nth-child(2){animation-delay:.15s}.zc-dots span:nth-child(3){animation-delay:.3s}@keyframes zcd{40%{transform:translateY(-5px)}}
.zc-in{display:flex;gap:8px;padding:10px;border-top:1px solid #e2e8f0;background:#fff;align-items:flex-end}.zc-in textarea{flex:1;resize:none;border:1px solid #cbd5e1;border-radius:14px;padding:9px 12px;font:14px system-ui;max-height:90px;outline:0;background:#f8fafc;color:#0f172a}.zc-in textarea:focus{border-color:#10b981;background:#fff}.zc-in button{border:0;background:linear-gradient(135deg,#10b981,#047857);color:#fff;width:42px;height:42px;border-radius:14px;cursor:pointer;display:grid;place-items:center}.zc-in button:disabled{opacity:.5}
.zc-gi{display:grid;gap:6px;margin-bottom:4px}.zc-gi input{border:1px solid #cbd5e1;border-radius:12px;padding:8px 11px;font:13px system-ui;background:#fff;color:#0f172a}
.zc-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}.zc-chips button{border:1px solid #a7f3d0;background:#ecfdf5;color:#047857;border-radius:999px;padding:6px 11px;font:600 12px system-ui;cursor:pointer}
.zc-help .ic{color:#059669;display:grid;place-items:center;width:22px}.zc-help a,.zc-help button.zc-l{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:11px 13px;color:#0f172a;text-decoration:none;font:600 13.5px system-ui;margin-bottom:8px;cursor:pointer;width:100%;text-align:left;transition:.2s}.zc-help a:hover,.zc-help button.zc-l:hover{border-color:#10b981;transform:translateX(3px)}.zc-help .ic{width:32px;height:32px;border-radius:10px;background:#ecfdf5;display:grid;place-items:center;font-size:16px}
.zc-foot{text-align:center;font:11px system-ui;color:#94a3b8;padding:6px;background:#fff}.zc-note{font-size:12px;color:#64748b;text-align:center;padding:2px 8px}
@media(max-width:520px){.zc-panel{right:8px;left:8px;width:auto;bottom:calc(86px + env(safe-area-inset-bottom));height:calc(100vh - 110px)}.zc-fab{width:56px;height:56px;right:12px}.zc-tip{display:none}}
@media(prefers-reduced-motion:reduce){.zc-fab:before,.zc-fab img{animation:none}}`;
    document.head.appendChild(css);
    const css2 = document.createElement('style'); css2.textContent = `
/* 2.1 new messenger look */
.zc-fab{z-index:2147483099;width:auto;height:56px;min-width:56px;padding:0 20px 0 16px;border-radius:28px;background:#0f172a;box-shadow:0 12px 32px #0f172a55;display:flex;align-items:center;justify-content:center;gap:10px;color:#fff}
.zc-fab:before{display:none}.zc-fab img{width:26px;height:26px;animation:none}.zc-fab svg{width:24px;height:24px}
.zc-fab:after{content:"Chat with us";font:700 14px system-ui;letter-spacing:.01em}.zc-fab:hover{background:#064e3b}
.zc-badge{top:-6px;right:-4px}
.zc-tip{display:none}
.zc-panel{z-index:2147483100;border-radius:26px;width:392px;border:1px solid #e2e8f0;box-shadow:0 40px 90px #0f172a40;background:#fff}
.zc-head{background:#fff;color:#0f172a;padding:16px 16px 0}.zc-head:after{display:none}
.zc-top img{width:44px;height:44px;border-radius:50%;padding:7px;background:linear-gradient(135deg,#d1fae5,#a7f3d0);box-shadow:0 0 0 3px #fff,0 0 0 4px #e2e8f0}
.zc-top b{font-size:16px;color:#0f172a}.zc-top small{color:#64748b;font-size:12.5px;display:flex;align-items:center;gap:6px}.zc-top small i{width:8px;height:8px;border-radius:50%;background:#22c55e;display:inline-block;box-shadow:0 0 0 3px #22c55e33}
.zc-x{background:#f1f5f9;color:#475569;border-radius:50%}.zc-x:hover{background:#e2e8f0}
.zc-tabs{gap:0;margin:14px -16px 0;border-bottom:1px solid #e2e8f0;padding:0 8px}.zc-tabs button{background:none;color:#64748b;border-radius:0;padding:11px 6px;font:600 13px system-ui;border-bottom:3px solid transparent;margin-bottom:-1px}
.zc-tabs button.on{background:none;color:#047857;border-bottom-color:#10b981;box-shadow:none}
.zc-body{background:#f8fafc;padding:16px 14px;gap:10px}
.zc-m{border-radius:18px;padding:10px 14px;line-height:1.45;box-shadow:0 1px 2px #0f172a0f}
.zc-m.me{background:#0f766e;background:linear-gradient(135deg,#059669,#0f766e);border-bottom-right-radius:5px}
.zc-m.bot{background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:5px;color:#0f172a}
.zc-m.sys{align-self:center;background:#e2e8f0;color:#475569;font-size:12.5px;border-radius:99px;text-align:center;box-shadow:none;max-width:92%}
.zc-in{padding:10px 12px 12px;border-top:0;background:#fff;box-shadow:0 -8px 20px #0f172a0a;align-items:center}
.zc-in textarea{border:1px solid #e2e8f0;background:#f8fafc;border-radius:22px;padding:11px 16px}.zc-in textarea:focus{outline:2px solid #10b981;outline-offset:0;background:#fff}
.zc-in button{width:44px;height:44px;border-radius:50%;border:0;background:#059669;display:grid;place-items:center;cursor:pointer;flex:0 0 auto;transition:.15s}.zc-in button:hover{background:#047857;transform:scale(1.06)}.zc-in button:disabled{opacity:.5}
.zc-chips button{background:#fff;border:1px solid #cbd5e1;color:#0f172a;border-radius:14px;padding:8px 13px;font:600 12.5px system-ui;transition:.15s}.zc-chips button:hover{border-color:#10b981;color:#047857;background:#ecfdf5}
.zc-help a,.zc-help button.zc-l{border-radius:16px;box-shadow:0 1px 2px #0f172a0a;transition:.15s}.zc-help a:hover,.zc-help button.zc-l:hover{border-color:#10b981;transform:translateX(3px)}
.zc-foot{border-top:1px solid #f1f5f9;padding:8px}
@media(max-width:520px){.zc-fab{right:12px;padding:0;width:56px}.zc-fab:after{display:none}
.zc-panel{inset:0;width:auto;max-width:none;height:auto;border-radius:0;border:0}.zc-panel.open{animation:zcup .28s both}}
@keyframes zcup{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}`;
    document.head.appendChild(css2);
    const icon = ai && ai.icon ? `<img src="${esc(ai.icon)}" alt="">` : '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4"/></svg>';
    const fab = document.createElement('button'); fab.className = 'zc-fab'; fab.setAttribute('aria-label', 'Open support chat'); fab.innerHTML = icon + '<span class="zc-badge" hidden>1</span>';
    const panel = document.createElement('div'); panel.className = 'zc-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Support chat');
    const tabs = [live && ['live', 'Live chat'], ai && ['ai', 'AI assistant'], ['help', 'Help']].filter(Boolean);
    panel.innerHTML = `<div class="zc-head"><div class="zc-top"><img src="${esc(logo)}" alt=""><div><b>${esc(name)} support</b><small><i></i>Online - replies in a few minutes</small></div><button class="zc-x" aria-label="Close">&times;</button></div><div class="zc-tabs">${tabs.map((t, i) => `<button data-t="${t[0]}" class="${i ? '' : 'on'}">${t[1]}</button>`).join('')}</div></div>
<div class="zc-pane ${live ? 'on' : ''}" id="zc-live"><div class="zc-body" id="zc-lm"></div><div class="zc-in"><textarea id="zc-li" rows="1" placeholder="Type your message" maxlength="1000"></textarea><button id="zc-ls" aria-label="Send"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg></button></div></div>
<div class="zc-pane ${!live && ai ? 'on' : ''}" id="zc-ai"><div class="zc-body" id="zc-am"></div><div class="zc-in"><textarea id="zc-ai-i" rows="1" placeholder="Ask anything about ${esc(name)}" maxlength="800"></textarea><button id="zc-as" aria-label="Send"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg></button></div></div>
<div class="zc-pane" id="zc-help"><div class="zc-body zc-help"><div class="zc-note">Quick links</div>
<a href="/help-center"><span class="ic">${ico('book')}</span>Help center</a><a href="/how-it-works"><span class="ic">${ico('compass')}</span>How it works</a><a href="/pricing"><span class="ic">${ico('coin')}</span>Fees and pricing</a><a href="/faq"><span class="ic">${ico('help')}</span>FAQ</a><a href="/gift-cards"><span class="ic">${ico('gift')}</span>Gift card brands</a>
${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener"><span class="ic">${ico('chat')}</span>WhatsApp support</a>` : ''}${cfg.whatsapp && cfg.whatsapp.number ? `<a href="https://wa.me/${esc(String(cfg.whatsapp.number).replace(/[^0-9]/g,''))}" target="_blank" rel="noopener"><span class="ic">${ico('bot')}</span>List via WhatsApp</a>` : ''}
${cfg.telegram && cfg.telegram.support ? `<a href="https://t.me/${esc(String(cfg.telegram.support).replace(/^@/, ''))}" target="_blank" rel="noopener"><span class="ic">${ico('send')}</span>Telegram support bot</a>` : ''}
${live ? `<button class="zc-l" data-go="live"><span class="ic">${ico('person')}</span>Talk to a person</button>` : ''}</div></div><div class="zc-foot">Made in India · ${esc((cfg.site && cfg.site.presented_by) || 'Clickdev Inc.')}</div>`;
    document.body.append(panel, fab);
    const badge = $('.zc-badge', fab);
    const setTab = (t) => { panel.querySelectorAll('.zc-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); panel.querySelectorAll('.zc-pane').forEach((p) => p.classList.toggle('on', p.id === 'zc-' + t)); if (t === 'live') pollNow(); const i = $('.zc-pane.on textarea', panel); if (i && innerWidth > 520) i.focus(); };
    panel.querySelectorAll('.zc-tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.t); });
    panel.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => setTab(b.dataset.go); });
    // ---------- live chat ----------
    let lastId = 0; let timer = null; let seen = 0; let hasChat = false; const lm = $('#zc-lm'); let guestFields = false;
    const fmt = (t) => { try { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
    const addLive = (m) => { if (m.id <= lastId) return; lastId = m.id; const d = document.createElement('div'); d.className = 'zc-m ' + (m.sender === 'user' ? 'me' : m.sender === 'admin' ? 'bot' : 'sys'); d.innerHTML = esc(m.body) + (m.sender !== 'system' ? `<small>${m.sender === 'admin' ? 'Support · ' : ''}${fmt(m.at)}</small>` : ''); lm.appendChild(d); lm.scrollTop = lm.scrollHeight; if (m.sender === 'admin' && !panel.classList.contains('open')) { seen++; badge.hidden = false; badge.textContent = String(seen); } };
    const intro = () => { if (lm.childElementCount) return; const d = document.createElement('div'); d.className = 'zc-m sys'; d.textContent = 'Send us a message. You do not need to log in.' + (cfg.livechat.offline ? ' ' + cfg.livechat.offline : ''); lm.appendChild(d); { const c = document.createElement('div'); c.className = 'zc-chips'; c.id = 'zc-qr'; ['Where is my withdrawal?', 'My listing was rejected', 'How do fees work?', 'Gift card question'].forEach((x) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.onclick = () => { li.value = x; c.remove(); sendLive(); }; c.appendChild(b); }); lm.appendChild(c); } if (!user) { const g = document.createElement('div'); g.className = 'zc-gi'; g.id = 'zc-g'; g.innerHTML = '<input id="zc-gn" placeholder="Your name (optional)" maxlength="60" autocomplete="name"><input id="zc-gc" placeholder="Email or phone so we can reach you (optional)" maxlength="120">'; lm.appendChild(g); guestFields = true; } };
    async function pollNow() { try { const r = await getJ('/api/livechat?after=' + lastId); hasChat = !!r.chat; if (!hasChat) intro(); (r.messages || []).forEach(addLive); } catch { /* retry on next tick */ } }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(async () => { if (hasChat || panel.classList.contains('open')) await pollNow(); schedule(); }, panel.classList.contains('open') ? 4000 : 20000); };
    const li = $('#zc-li'); const ls = $('#zc-ls');
    async function sendLive() {
      const body = li ? li.value.trim() : ''; if (!body) return; ls.disabled = true;
      try {
        const g = guestFields ? { name: ($('#zc-gn') || {}).value, contact: ($('#zc-gc') || {}).value } : {};
        await getJ('/api/livechat/message', { method: 'POST', headers: { 'content-type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: JSON.stringify({ body, ...g }) });
        li.value = ''; hasChat = true; const gi = $('#zc-g'); if (gi) { gi.remove(); guestFields = false; } await pollNow();
      } catch (e) { const d = document.createElement('div'); d.className = 'zc-m sys'; d.textContent = e.message; lm.appendChild(d); lm.scrollTop = lm.scrollHeight; }
      ls.disabled = false; li.focus();
    }
    if (live) { ls.onclick = sendLive; li.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendLive(); } }; pollNow().then(() => { if (hasChat && lastId) { /* existing chat: keep it quiet until new replies arrive */ } }); schedule(); }
    // ---------- AI assistant ----------
    const am = $('#zc-am'); const hist = [];
    const bub = (role, text) => { const d = document.createElement('div'); d.className = 'zc-m ' + (role === 'user' ? 'me' : 'bot'); d.textContent = text; am.appendChild(d); am.scrollTop = am.scrollHeight; return d; };
    if (ai) {
      bub('model', ai.welcome || 'Hi! Ask me anything about the platform.');
      const chips = document.createElement('div'); chips.className = 'zc-chips'; ['How do I sell?', 'What are the fees?', 'How do gift cards work?'].forEach((q) => { const b = document.createElement('button'); b.textContent = q; b.onclick = () => { $('#zc-ai-i').value = q; sendAi(); chips.remove(); }; chips.appendChild(b); }); am.appendChild(chips);
      const ai_i = $('#zc-ai-i'); const as = $('#zc-as');
      async function sendAi() {
        const text = ai_i.value.trim(); if (!text) return; ai_i.value = ''; bub('user', text); as.disabled = true;
        const wait = document.createElement('div'); wait.className = 'zc-m bot zc-dots'; wait.innerHTML = '<span></span><span></span><span></span>'; am.appendChild(wait); am.scrollTop = am.scrollHeight;
        try { const j = await getJ('/api/ai/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: JSON.stringify({ message: text, history: user ? undefined : hist.slice(-12) }) }); wait.remove(); bub('model', j.reply); hist.push({ role: 'user', content: text }, { role: 'model', content: j.reply }); }
        catch (e) { wait.remove(); bub('model', e.message || 'Something went wrong.'); }
        as.disabled = false;
      }
      as.onclick = sendAi; ai_i.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAi(); } };
    }
    // ---------- open / close ----------
    const toggle = (open) => { const o = open === undefined ? !panel.classList.contains('open') : open; panel.classList.toggle('open', o); if (o) { seen = 0; badge.hidden = true; const tip = $('.zc-tip'); if (tip) tip.remove(); const cur = (panel.querySelector('.zc-tabs button.on') || {}).dataset; if (cur && cur.t === 'live') pollNow(); } schedule(); };
    fab.onclick = () => toggle(); $('.zc-x', panel).onclick = () => toggle(false);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
    window.zovoChat = { open: (t) => { toggle(true); if (t) setTab(t); } };
    if (!sessionStorage.getItem('zc-tip')) setTimeout(() => { if (panel.classList.contains('open')) return; const t = document.createElement('div'); t.className = 'zc-tip'; t.textContent = live ? 'Need help? Chat with us, no login needed.' : 'Ask our AI assistant'; document.body.appendChild(t); try { sessionStorage.setItem('zc-tip', '1'); } catch { /* ignore */ } setTimeout(() => t.remove(), 7000); }, 4000);
  })();
})();
