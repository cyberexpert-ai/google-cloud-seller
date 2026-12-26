'use strict';
// Floating assistant (Gemini). Appears on every page only when the server says the assistant is configured and switched on.
(function () {
  if (window.__finzoAssistant) return; window.__finzoAssistant = true;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const BOT = '<svg viewBox="0 0 48 48" width="30" height="30" aria-hidden="true"><rect x="9" y="14" width="30" height="24" rx="8" fill="#fff"/><circle cx="19" cy="26" r="3.4" fill="#047857"/><circle cx="29" cy="26" r="3.4" fill="#047857"/><rect x="21" y="31" width="6" height="2" rx="1" fill="#047857"/><rect x="22.6" y="6" width="2.8" height="8" rx="1.4" fill="#fff"/><circle cx="24" cy="6" r="3" fill="#fff"/><rect x="4" y="22" width="4" height="9" rx="2" fill="#fff"/><rect x="40" y="22" width="4" height="9" rx="2" fill="#fff"/></svg>';
  async function boot() {
    let cfg; try { cfg = await (await fetch('/api/public/config', { credentials: 'same-origin' })).json(); } catch { return; }
    const ai = cfg && cfg.ai; if (!ai || !ai.enabled) return;
    let csrf = null; let user = null;
    try { const m = await (await fetch('/api/auth/me', { credentials: 'same-origin' })).json(); user = m.user; csrf = m.csrf || null; } catch { /* guest */ }
    if (!user && !ai.guests) return;
    const css = document.createElement('style');
    css.textContent = `#fzb{position:fixed;right:16px;bottom:16px;z-index:9990;width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;background:linear-gradient(135deg,#059669,#0d9488);box-shadow:0 8px 24px rgba(5,150,105,.45);display:flex;align-items:center;justify-content:center;padding:0;animation:fzbp 3s ease-in-out infinite}
#fzb img{width:100%;height:100%;border-radius:50%;object-fit:cover}#fzb:hover{transform:scale(1.07)}@keyframes fzbp{0%,100%{box-shadow:0 8px 24px rgba(5,150,105,.45)}50%{box-shadow:0 8px 34px rgba(5,150,105,.75)}}
#fzp{position:fixed;right:16px;bottom:88px;z-index:9991;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));background:var(--card,#fff);color:var(--text,#0f172a);border:1px solid rgba(100,116,139,.3);border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.28);display:none;flex-direction:column;overflow:hidden;font:14px/1.45 system-ui,Segoe UI,Roboto,sans-serif}
#fzp.open{display:flex;animation:fzin .2s ease-out}@keyframes fzin{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
#fzp header{display:flex;align-items:center;gap:10px;padding:12px 14px;background:linear-gradient(135deg,#059669,#0d9488);color:#fff}#fzp header b{flex:1}#fzp header button{background:rgba(255,255,255,.2);color:#fff;border:0;border-radius:8px;padding:4px 8px;cursor:pointer;font:inherit}
#fzm{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:rgba(148,163,184,.08)}.fzr{max-width:86%;padding:8px 12px;border-radius:14px;word-wrap:break-word}.fzr.u{align-self:flex-end;background:#059669;color:#fff;border-bottom-right-radius:4px}.fzr.m{align-self:flex-start;background:var(--card,#fff);border:1px solid rgba(100,116,139,.25);border-bottom-left-radius:4px}
#fzc{display:flex;gap:6px;flex-wrap:wrap;padding:6px 12px}#fzc button{border:1px solid rgba(5,150,105,.5);background:transparent;color:inherit;border-radius:999px;padding:4px 10px;cursor:pointer;font:inherit;font-size:12px}
#fzf{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(100,116,139,.25)}#fzf input{flex:1;padding:9px 12px;border-radius:12px;border:1px solid rgba(100,116,139,.4);background:transparent;color:inherit;font:inherit;min-width:0}#fzf button{background:#059669;color:#fff;border:0;border-radius:12px;padding:0 14px;cursor:pointer;font:inherit}#fzf button:disabled{opacity:.5}
#fzh{font-size:11px;text-align:center;padding:0 10px 8px;opacity:.7}#fzh a{color:inherit}.fzd span{display:inline-block;width:6px;height:6px;margin:0 2px;background:#64748b;border-radius:50%;animation:fzd 1s infinite}.fzd span:nth-child(2){animation-delay:.15s}.fzd span:nth-child(3){animation-delay:.3s}@keyframes fzd{0%,80%,100%{opacity:.25}40%{opacity:1}}
@media(prefers-reduced-motion:reduce){#fzb,#fzp.open{animation:none}}`;
    document.head.appendChild(css);
    const btn = document.createElement('button'); btn.id = 'fzb'; btn.type = 'button'; btn.setAttribute('aria-label', 'Open assistant');
    btn.innerHTML = ai.icon ? `<img src="${esc(ai.icon)}" alt="">` : BOT;
    const panel = document.createElement('div'); panel.id = 'fzp'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Assistant');
    const chips = user ? ['My balance', 'My latest listings', 'Status of my withdrawals', 'How do I sell?', 'Gift card help'] : ['How does it work?', 'What can I sell?', 'Gift card brands', 'Withdrawal methods'];
    panel.innerHTML = `<header><b>${esc(ai.name || 'Assistant')} assistant</b>${user ? '<button type="button" id="fzx" title="Clear this chat">Clear</button>' : ''}<button type="button" id="fzq" aria-label="Close">✕</button></header><div id="fzm" aria-live="polite"></div><div id="fzc">${chips.map((c) => `<button type="button">${esc(c)}</button>`).join('')}</div><form id="fzf"><input id="fzi" maxlength="600" placeholder="Ask anything…" autocomplete="off"><button>Send</button></form><div id="fzh">${user ? '<a href="/app#/chat">Talk to a person</a> · ' : '<a href="/app#/login">Log in</a> for account answers · '}Never share passwords or OTPs here.</div>`;
    document.body.append(btn, panel);
    const box = panel.querySelector('#fzm'); const input = panel.querySelector('#fzi'); const form = panel.querySelector('#fzf');
    const hist = []; let loaded = false; let busy = false;
    const bubble = (role, text) => { const d = document.createElement('div'); d.className = `fzr ${role === 'user' ? 'u' : 'm'}`; d.innerHTML = fmt(text); box.appendChild(d); box.scrollTop = box.scrollHeight; return d; };
    async function open() {
      panel.classList.add('open'); input.focus();
      if (loaded) return; loaded = true; bubble('model', ai.welcome);
      if (user) { try { const h = await (await fetch('/api/ai/history', { credentials: 'same-origin' })).json(); if (Array.isArray(h) && h.length) { box.innerHTML = ''; h.forEach((m) => bubble(m.role, m.content)); } } catch { /* fresh chat */ } }
    }
    btn.onclick = () => (panel.classList.contains('open') ? panel.classList.remove('open') : open());
    panel.querySelector('#fzq').onclick = () => panel.classList.remove('open');
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.classList.remove('open'); });
    const clear = panel.querySelector('#fzx');
    if (clear) clear.onclick = async () => { try { await fetch('/api/ai/history', { method: 'DELETE', credentials: 'same-origin', headers: csrf ? { 'X-CSRF-Token': csrf } : {} }); } catch { /* ignore */ } box.innerHTML = ''; bubble('model', ai.welcome); };
    async function send(text) {
      text = String(text || '').trim(); if (!text || busy) return; busy = true; form.querySelector('button').disabled = true;
      bubble('user', text); input.value = ''; panel.querySelector('#fzc').style.display = 'none';
      const wait = document.createElement('div'); wait.className = 'fzr m fzd'; wait.innerHTML = '<span></span><span></span><span></span>'; box.appendChild(wait); box.scrollTop = box.scrollHeight;
      try {
        const r = await fetch('/api/ai/chat', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: JSON.stringify({ message: text, history: user ? undefined : hist.slice(-8) }) });
        const j = await r.json().catch(() => ({})); wait.remove();
        if (!r.ok) bubble('model', j.error || 'The assistant is not available right now.');
        else { bubble('model', j.reply); hist.push({ role: 'user', content: text }, { role: 'model', content: j.reply }); }
      } catch { wait.remove(); bubble('model', 'No connection. Please try again.'); }
      busy = false; form.querySelector('button').disabled = false; input.focus();
    }
    form.onsubmit = (e) => { e.preventDefault(); send(input.value); };
    panel.querySelectorAll('#fzc button').forEach((b) => { b.onclick = () => send(b.textContent); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
