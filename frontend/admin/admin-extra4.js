'use strict';
// Admin additions, release 1.8 (loaded after admin-extra3.js): optional rejection screenshot, brand manager (one 1200x400 photo per brand,
// variants + Custom min/max, add/edit/delete), assistant settings + robot icon, WhatsApp status page.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const add = (group, items) => { const g = MENU.find((m) => m[0] === group); if (g) g[1].push(...items); };
  add('COMMUNICATION', [['aiassistant', 'AI Assistant (Gemini)'], ['whatsapp', 'WhatsApp']]);
  const chk = (id, on, text) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>${text}</span></label>`;
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;

  // ================= optional screenshot for the next rejection =================
  let proof = null;
  const chip = document.createElement('div');
  chip.id = 'proofchip';
  chip.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:55;background:var(--card,#fff);border:1px solid var(--line,#d8dee6);border-radius:14px;padding:8px 12px;box-shadow:0 6px 20px rgba(0,0,0,.14);font-size:.85rem;display:flex;gap:8px;align-items:center;max-width:min(360px,calc(100vw - 28px))';
  chip.innerHTML = '<label style="margin:0;cursor:pointer" title="Optional: attach a screenshot, then press Reject / Refund. The user will see it next to the reason.">📎 <span id="proofmsg">Rejection screenshot (optional)</span><input type="file" id="prooffile" accept="image/png,image/jpeg,image/webp" hidden></label><button type="button" class="sec" id="proofx" hidden style="padding:2px 8px">✕</button>';
  const mount = () => { if (!chip.isConnected && document.body) document.body.appendChild(chip); };
  mount(); new MutationObserver(mount).observe(document.documentElement, { childList: true });
  const setProof = (f) => { proof = f; q('#proofmsg').textContent = f ? `Attached: ${f.name.slice(0, 28)} - used for the next rejection` : 'Rejection screenshot (optional)'; q('#proofx').hidden = !f; };
  q('#prooffile').onchange = (e) => { const f = e.target.files[0]; if (f && f.size > 5 * 1024 * 1024) { alert('Screenshot is too large (max 5 MB)'); e.target.value = ''; return; } setProof(f || null); };
  q('#proofx').onclick = () => { q('#prooffile').value = ''; setProof(null); };
  const baseApi = window.api;
  window.api = async function (path, o = {}) {
    const isReject = o.method === 'POST' && o.body && !(o.body instanceof FormData) && (/^\/withdrawals\/[^/]+\/reject$/.test(path) || /^\/giftwd\/[^/]+\/(reject|refund)$/.test(path) || (/^\/listings\/[^/]+\/status$/.test(path) && o.body.status === 'rejected'));
    if (!isReject || !proof) return baseApi(path, o);
    const f = new FormData(); Object.entries(o.body).forEach(([k, v]) => { if (v !== undefined && v !== null) f.append(k, v); }); f.append('proof', proof);
    const r = await baseApi(path, { ...o, body: f });
    q('#prooffile').value = ''; setProof(null); return r;
  };

  // ================= gift card brand manager =================
  const PAGE = 40; let GS = null; let gsPage = 0; let gsQ = ''; let gsCat = '';
  const brandRow = (b) => `<tr><td><img src="${esc(b.image_url)}" width="120" height="40" loading="lazy" alt="" style="border-radius:6px;object-fit:cover;background:#e8f1ee" onerror="this.style.visibility='hidden'"></td>
    <td><b>${esc(b.name)}</b><br><small>${esc(b.slug)}${b.category ? ` · ${esc(b.category)}` : ''}</small></td><td>${b.active ? badge('active') : badge('hidden')}</td>
    <td>${b.denominations && b.denominations.length ? b.denominations.map((d) => money(d)).join(', ') : '<small>default list</small>'}<br><small>${b.custom_enabled ? `Custom ${money(b.custom_min)} - ${money(b.custom_max)}` : 'No custom amount'}</small></td>
    <td class="row"><button class="sec gse" data-id="${b.id}">Edit</button><button class="sec gsd" data-id="${b.id}">Delete</button></td></tr>`;
  const gsFiltered = () => GS.brands.filter((b) => (!gsQ || b.name.toLowerCase().includes(gsQ) || b.slug.includes(gsQ)) && (!gsCat || b.category === gsCat));
  const gsDraw = () => {
    const f = gsFiltered(); const pages = Math.max(1, Math.ceil(f.length / PAGE)); gsPage = Math.min(gsPage, pages - 1);
    q('#gsrows').innerHTML = f.slice(gsPage * PAGE, gsPage * PAGE + PAGE).map(brandRow).join('') || '<tr><td colspan="5">No brand found</td></tr>';
    q('#gspg').textContent = `${f.length} brands · page ${gsPage + 1} of ${pages}`;
    q('#gsprev').disabled = gsPage === 0; q('#gsnext').disabled = gsPage >= pages - 1;
    qa('.gse').forEach((b) => { b.onclick = () => gsForm(GS.brands.find((x) => x.id === b.dataset.id)); });
    qa('.gsd').forEach((b) => { b.onclick = async () => { const br = GS.brands.find((x) => x.id === b.dataset.id); if (!confirm(`Delete "${br.name}"? Its gift cards will be switched off. Past orders stay in the history.`)) return; try { await api(`/gift-store/brands/${br.id}`, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };
  V.giftstore = async () => {
    GS = await api('/gift-store'); gsPage = 0; gsQ = ''; gsCat = '';
    return `<h1>Gift Card Store</h1>
      <div class="card"><h2>Variants (values) for all brands</h2><p>Each brand gets one picture (1200 × 400 px) and these fixed values, plus an optional <b>Custom</b> amount with its own minimum and maximum. A brand can have its own list in its Edit form.</p>
        <label>Fixed values (comma separated)</label><input id="gsd" value="${esc(GS.denominations.join(', '))}"><div class="row" style="margin-top:8px"><button id="gsdsave">Save variants</button><button class="sec" id="gsdreset">Reset to 500 … 50,000</button><button class="sec" id="gssync">Rebuild gift cards</button><span id="gsdmsg"></span></div></div>
      <div class="card"><div class="row" style="gap:10px;flex-wrap:wrap"><input id="gsq" type="search" placeholder="Search brands" style="flex:1 1 200px"><select id="gscat"><option value="">All categories</option>${GS.categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select><button id="gsnew">+ Add brand</button></div>
        <div class="table-wrap"><table><tr><th>Photo</th><th>Brand</th><th>Status</th><th>Variants</th><th></th></tr><tbody id="gsrows"></tbody></table></div>
        <div class="row" style="justify-content:space-between;margin-top:8px"><span id="gspg"></span><span class="row"><button class="sec" id="gsprev">Previous</button><button class="sec" id="gsnext">Next</button></span></div></div>`;
  };
  V.giftstore.bind = () => {
    gsDraw();
    q('#gsq').oninput = (e) => { gsQ = e.target.value.trim().toLowerCase(); gsPage = 0; gsDraw(); };
    q('#gscat').onchange = (e) => { gsCat = e.target.value; gsPage = 0; gsDraw(); };
    q('#gsprev').onclick = () => { gsPage -= 1; gsDraw(); }; q('#gsnext').onclick = () => { gsPage += 1; gsDraw(); };
    q('#gsnew').onclick = () => gsForm(null);
    const msg = (t) => { q('#gsdmsg').textContent = t; };
    q('#gsdsave').onclick = async () => { try { await api('/gift-store/denominations', { method: 'PUT', body: { denominations: q('#gsd').value } }); msg('Saved'); route(); } catch (e) { fail(e); } };
    q('#gsdreset').onclick = () => { q('#gsd').value = GS.defaults.join(', '); };
    q('#gssync').onclick = async () => { try { msg('Working…'); await api('/gift-store/sync', { method: 'POST' }); msg('Done'); } catch (e) { fail(e); } };
  };
  function gsForm(b) {
    const nu = !b; b = b || { name: '', slug: '', active: true, sort_order: 100, denominations: [], custom_enabled: true, custom_min: 500, custom_max: 50000, category: '', description: '', image_url: '' };
    const ov = document.createElement('div'); ov.id = 'gsov';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px';
    ov.innerHTML = `<div class="card" style="max-width:640px;width:100%;margin:0"><h2>${nu ? 'Add brand' : `Edit ${esc(b.name)}`}</h2>
      ${inp('bn', 'Brand name', b.name)}${inp('bs', 'Brand id (letters, numbers, hyphen)', b.slug, nu ? '' : '')}
      <label>Category</label><input id="bc" list="bcl" value="${esc(b.category || '')}"><datalist id="bcl">${GS.categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <label>Description (optional)</label><textarea id="bd" rows="2">${esc(b.description || '')}</textarea>
      <label>Own fixed values for this brand (empty = use the common list)</label><input id="bv" value="${esc((b.denominations || []).join(', '))}" placeholder="500, 1000, 2000">
      ${chk('bce', b.custom_enabled, 'Allow a Custom amount')}<div class="row" style="gap:10px"><div style="flex:1">${inp('bcmin', 'Custom minimum (₹)', b.custom_min, 'type="number" min="1"')}</div><div style="flex:1">${inp('bcmax', 'Custom maximum (₹)', b.custom_max, 'type="number" min="1"')}</div></div>
      <div class="row" style="gap:10px"><div style="flex:1">${inp('bso', 'Sort order (small = first)', b.sort_order, 'type="number"')}</div><div style="flex:1;align-self:end">${chk('ba', b.active, 'Visible to users')}</div></div>
      <label>Photo (PNG or JPEG, exactly 1200 × 400 px, one photo for all variants)</label>
      ${nu ? '<p><small>Save the brand first, then upload a photo. Until then the repository picture gift-card-images/&lt;brand id&gt;.png is used.</small></p>' : `<div class="row" style="gap:12px;align-items:center;flex-wrap:wrap"><img id="bimg" src="${esc(b.image_url)}" width="240" height="80" style="border-radius:8px;object-fit:cover;background:#e8f1ee" alt=""><input type="file" id="bf" accept="image/png,image/jpeg"><button type="button" class="sec" id="bup">Upload</button>${b.image_path ? '<button type="button" class="sec" id="bdel">Use default photo</button>' : ''}</div>`}
      <div id="berr" class="err"></div><div class="row" style="margin-top:12px"><button id="bsave">Save brand</button><button class="sec" id="bcancel">Close</button></div></div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove(); ov.querySelector('#bcancel').onclick = close;
    ov.querySelector('#bsave').onclick = async () => {
      const g = (id) => ov.querySelector(id);
      const body = { id: b.id, name: g('#bn').value, slug: g('#bs').value, category: g('#bc').value, description: g('#bd').value, denominations: g('#bv').value, custom_enabled: g('#bce').checked, custom_min: g('#bcmin').value, custom_max: g('#bcmax').value, sort_order: g('#bso').value, active: g('#ba').checked, image_ext: b.image_ext || 'png', provider_id: b.provider_id || '' };
      try { await api('/gift-store/brands', { method: 'POST', body }); close(); route(); } catch (e) { g('#berr').textContent = e.message; }
    };
    if (!nu) {
      ov.querySelector('#bup').onclick = async () => {
        const f = ov.querySelector('#bf').files[0]; if (!f) { ov.querySelector('#berr').textContent = 'Choose a picture first'; return; }
        const fm = new FormData(); fm.append('file', f);
        try { const r = await api(`/gift-store/brands/${b.id}/image`, { method: 'POST', body: fm }); ov.querySelector('#bimg').src = r.image_url; ov.querySelector('#berr').textContent = 'Photo updated'; } catch (e) { ov.querySelector('#berr').textContent = e.message; }
      };
      const d = ov.querySelector('#bdel'); if (d) d.onclick = async () => { try { await api(`/gift-store/brands/${b.id}/image`, { method: 'DELETE' }); close(); route(); } catch (e) { ov.querySelector('#berr').textContent = e.message; } };
    }
  }

  // ================= AI assistant =================
  V.aiassistant = async () => {
    const s = await api('/ai'); const c = s.settings;
    return `<h1>AI Assistant (Gemini)</h1>
      <div class="card"><h2>Status</h2><p>${s.configured ? `<b>Ready.</b> Model: ${esc(s.model)}` : '<b>Not active.</b> Add the environment variable <code>GEMINI_API_KEY</code> on Render (Google AI Studio key). Until then the robot button is hidden on every page.'}</p></div>
      <div class="card"><h2>Robot icon</h2><p>The icon shown in the corner of every page. PNG, JPEG or WebP, up to 2 MB, square works best.</p>
        <div class="row" style="gap:12px;align-items:center">${s.icon ? `<img src="${esc(s.icon)}" width="56" height="56" style="border-radius:50%;object-fit:cover" alt="">` : '<span>Default robot icon</span>'}<input type="file" id="aif" accept="image/png,image/jpeg,image/webp"><button id="aiup" class="sec">Upload</button>${s.icon ? '<button id="aidel" class="sec">Remove</button>' : ''}</div></div>
      <div class="card"><h2>Settings</h2>${chk('aie', c.enabled, 'Assistant switched on')}${chk('aig', c.guests, 'Also available to visitors who are not logged in (public questions only)')}
        <div class="row" style="gap:10px"><div style="flex:1">${inp('ail', 'Messages per user per day', c.daily_limit, 'type="number" min="1" max="500"')}</div><div style="flex:1">${inp('aigl', 'Messages per visitor per day', c.guest_daily_limit, 'type="number" min="1" max="100"')}</div></div>
        ${inp('aiw', 'Welcome message', c.welcome)}<label>Extra instructions for the assistant (tone, offers, rules)</label><textarea id="aix" rows="4" maxlength="1500">${esc(c.extra)}</textarea>
        <div class="row" style="margin-top:10px"><button id="aisave">Save</button><span id="aimsg"></span></div>
        <p><small>The assistant reads only the logged-in user's own balance, listings, withdrawals, notifications and tickets. It never sees gift card codes, PINs or bank numbers, and cannot approve, pay or refund anything.</small></p></div>`;
  };
  V.aiassistant.bind = () => {
    q('#aisave').onclick = async () => { try { await api('/ai', { method: 'PUT', body: { enabled: q('#aie').checked, guests: q('#aig').checked, daily_limit: q('#ail').value, guest_daily_limit: q('#aigl').value, welcome: q('#aiw').value, extra: q('#aix').value } }); q('#aimsg').textContent = 'Saved'; } catch (e) { fail(e); } };
    q('#aiup').onclick = async () => { const f = q('#aif').files[0]; if (!f) return alert('Choose a picture first'); const fm = new FormData(); fm.append('file', f); try { await api('/branding/bot_icon', { method: 'POST', body: fm }); route(); } catch (e) { fail(e); } };
    const d = q('#aidel'); if (d) d.onclick = async () => { try { await api('/branding/bot_icon', { method: 'DELETE' }); route(); } catch (e) { fail(e); } };
  };

  // ================= WhatsApp =================
  V.whatsapp = async () => {
    const s = await api('/whatsapp'); const tick = (k) => (s.env[k] ? '✅' : '⬜');
    return `<h1>WhatsApp</h1>
      <div class="card"><h2>Status</h2><p>${s.configured ? (s.enabled ? '<b>Live.</b> Users see the WhatsApp option and can link their number.' : '<b>Configured but switched off.</b>') : '<b>Not configured.</b> WhatsApp is hidden everywhere on the website and in the app until the variables below are set on Render.'}</p>
        <p>${tick('WHATSAPP_TOKEN')} WHATSAPP_TOKEN<br>${tick('WHATSAPP_PHONE_NUMBER_ID')} WHATSAPP_PHONE_NUMBER_ID<br>${tick('WHATSAPP_VERIFY_TOKEN')} WHATSAPP_VERIFY_TOKEN<br>${tick('WHATSAPP_APP_SECRET')} WHATSAPP_APP_SECRET<br>${tick('WHATSAPP_BUSINESS_NUMBER')} WHATSAPP_BUSINESS_NUMBER (optional, shows an "Open WhatsApp" button)</p>
        <p>Webhook URL for Meta: <code>${esc(s.webhook_url)}</code><br>Linked users: <b>${s.linked_users}</b></p>${chk('wsw', s.switch, 'WhatsApp switched on (only works when configured)')}<div class="row" style="margin-top:8px"><button id="wsave">Save</button><span id="wmsg"></span></div></div>
      ${s.configured ? '<div class="card"><h2>Send a test message</h2><p><small>Meta only lets you message a number that wrote to you in the last 24 hours (or a test number in Meta settings).</small></p><input id="wto" placeholder="919876543210"><button id="wtest" class="sec" style="margin-top:8px">Send test</button></div>' : ''}`;
  };
  V.whatsapp.bind = () => {
    q('#wsave').onclick = async () => { try { await api('/whatsapp', { method: 'PUT', body: { switch: q('#wsw').checked } }); q('#wmsg').textContent = 'Saved'; } catch (e) { fail(e); } };
    const t = q('#wtest'); if (t) t.onclick = async () => { try { const r = await api('/whatsapp/test', { method: 'POST', body: { to: q('#wto').value } }); alert(r.ok ? 'Sent' : `Not sent: ${r.error}`); } catch (e) { fail(e); } };
  };
})();
