'use strict';
// Admin additions (loaded after admin.js): branding, GST, feature switches, sounds, listing fields, gift cards, banners, legal pages, exports, bot status.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fd = (o) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null) f.append(k, v); }); return f; };
  const chk = (id, on) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>`;
  const fail = (e) => alert(e.message || 'Failed');
  let SITE = 'FINZO CLOUD';

  // ---- menu ----
  const add = (group, items) => { const g = MENU.find((m) => m[0] === group); if (g) g[1].push(...items); else MENU.push([group, items]); };
  add('SETTINGS', [['brandset', 'Branding, GST & Switches'], ['sounds', 'Website Sounds'], ['botstatus', 'Bot and Service Status']]);
  add('LISTINGS', [['fields', 'Listing Fields']]);
  add('FINANCE', [['giftcards', 'Gift Cards'], ['giftorders', 'Gift Card Orders']]);
  add('CONTENT', [['legal', 'Legal Pages']]);
  fetch('/api/public/config').then((r) => r.json()).then((c) => { if (c.brand && c.brand.name) SITE = c.brand.name; document.title = `${SITE} Admin`; }).catch(() => {});
  const _shell = shell; shell = function (a, h) { return _shell(a, h).replace('FINZO CLOUD Admin', `${esc(SITE)} Admin`); }; // eslint-disable-line no-global-assign

  // ---- branding / GST / switches ----
  V.brandset = async () => {
    const s = await api('/app-settings'); const st = s.status; const asset = (k, label) => `<div class="card"><b>${label}</b><div>${s.assets[k] ? `<img src="${esc(s.assets[k])}" height="48" alt="">` : '<span>Using the built-in default</span>'}</div><div class="row"><input type="file" class="bf" data-k="${k}" accept="image/*"><button class="sec bu" data-k="${k}">Upload</button>${s.assets[k] ? `<button class="danger br" data-k="${k}">Remove</button>` : ''}</div></div>`;
    return `<h1>Branding, GST and switches</h1>
    <form id="f" class="card"><h2>Name</h2><label>Site name (shown on the website, Seller Bot, Support Bot and in every message)</label><input id="sn" value="${esc(s.site_name)}" maxlength="40">
    <label>Company name used in channel announcements (leave blank to use the site name; "Team" is added automatically)</label><input id="cn" value="${esc(s.company_name)}" maxlength="40">
    <h2>GST</h2><label>GST percent</label><input id="gp" type="number" step="0.01" min="0" max="100" value="${s.gst_percent}">
    ${chk('gw', s.gst_on_withdrawal)}Deduct GST from withdrawals</span></label>${chk('gg', s.gst_on_giftcard)}Add GST to gift card purchases</span></label>
    <h2>Withdrawal fees (deducted from each withdrawal)</h2>${inp('fpf', 'Platform fee, flat amount', s.fees.platform_fee_flat, 'type="number" step="0.01" min="0"')}${inp('fpp', 'Platform fee, percent', s.fees.platform_fee_percent, 'type="number" step="0.01" min="0" max="100"')}${inp('frf', 'RBI / payment network fee, flat amount (bank and UPI)', s.fees.rbi_fee_flat, 'type="number" step="0.01" min="0"')}${inp('frp', 'RBI / payment network fee, percent (bank and UPI)', s.fees.rbi_fee_percent, 'type="number" step="0.01" min="0" max="100"')}
    <h2>Gift card fee (added to each gift card purchase)</h2>${inp('fgp', 'Provider fee, percent', s.fees.giftcard_provider_fee_percent, 'type="number" step="0.01" min="0" max="100"')}
    <h2>Withdrawal methods</h2>${['bank', 'upi'].map((m) => `${chk('pm-' + m, s.supported_payment_methods.includes(m))}${m.toUpperCase()}</span></label>`).join('')}
    <h2>Channels (via the notifier bot)</h2><label>Withdrawal announcement channel (chat id like -1001234567890 or @name)</label><input id="wc" value="${esc(s.withdrawal_channel_id)}">
    <label>New-signup private admin channel</label><input id="sc" value="${esc(s.signup_channel_id)}">${chk('ap', s.channel_attach_proof)}Allow screenshot when marking paid (screenshot is never posted to the channel)</span></label>
    <h2>Features and commands (website and both bots)</h2><div class="grid">${Object.entries(s.feature_labels).map(([k, l]) => `<div class="card">${chk('ft-' + k, s.features[k] !== false)}${esc(l)}</span></label></div>`).join('')}</div>
    <div id="err" class="err"></div><button>Save settings</button></form>
    <h2>Logo, favicon and share image</h2><div class="grid">${asset('logo', 'Logo')}${asset('favicon', 'Favicon')}${asset('og_image', 'Share image (social preview)')}</div>
    <div class="card"><h2>Service status</h2><p>Notifier bot token: <b>${st.notifier_bot ? 'set' : 'missing'}</b> · Firebase web config: <b>${st.firebase_web ? 'set' : 'missing'}</b> · Firebase admin key: <b>${st.firebase_admin ? 'set' : 'missing'}</b> · Gift card provider: <b>${esc(st.giftcard_provider)}</b></p>
    <p>Uploads are stored on the server disk. On a free Render plan the disk is wiped on each restart or deploy, so re-upload them or add a persistent disk.</p></div>`;
  };
  V.brandset.bind = () => {
    q('#f').onsubmit = async (e) => {
      e.preventDefault();
      const features = {}; qa('[id^="ft-"]').forEach((i) => { features[i.id.slice(3)] = i.checked; });
      try {
        await api('/app-settings', { method: 'PUT', body: { site_name: q('#sn').value, company_name: q('#cn').value, gst_percent: q('#gp').value, platform_fee_flat: q('#fpf').value, platform_fee_percent: q('#fpp').value, rbi_fee_flat: q('#frf').value, rbi_fee_percent: q('#frp').value, giftcard_provider_fee_percent: q('#fgp').value, gst_on_withdrawal: q('#gw').checked, gst_on_giftcard: q('#gg').checked, channel_attach_proof: q('#ap').checked, supported_payment_methods: ['bank', 'upi'].filter((m) => q('#pm-' + m).checked), withdrawal_channel_id: q('#wc').value, signup_channel_id: q('#sc').value, features } });
        alert('Saved. The new name appears everywhere within a minute.'); route();
      } catch (x) { q('#err').textContent = x.message; }
    };
    qa('.bu').forEach((b) => b.onclick = async () => { const f = q(`.bf[data-k="${b.dataset.k}"]`).files[0]; if (!f) return alert('Choose a file first'); try { await api('/branding/' + b.dataset.k, { method: 'POST', body: fd({ file: f }) }); route(); } catch (x) { fail(x); } });
    qa('.br').forEach((b) => b.onclick = async () => { try { await api('/branding/' + b.dataset.k, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ---- sounds ----
  V.sounds = async () => {
    const s = await api('/app-settings');
    return `<h1>Website sounds</h1><p>Upload an mp3, ogg or wav (max 2 MB is recommended) for each event. Events without a file stay silent.</p>` + table(['Event', 'Current', 'Upload', ''], Object.entries(s.sound_events).map(([k, l]) => `<tr><td>${esc(l)}</td><td>${s.sounds[k] ? `<audio controls src="${esc(s.sounds[k])}" style="height:32px"></audio>` : 'None'}</td><td><input type="file" class="sf" data-k="${k}" accept="audio/*"></td><td class="row"><button class="sec su" data-k="${k}">Upload</button>${s.sounds[k] ? `<button class="danger sr" data-k="${k}">Remove</button>` : ''}</td></tr>`));
  };
  V.sounds.bind = () => {
    qa('.su').forEach((b) => b.onclick = async () => { const f = q(`.sf[data-k="${b.dataset.k}"]`).files[0]; if (!f) return alert('Choose a file first'); try { await api('/sounds/' + b.dataset.k, { method: 'POST', body: fd({ file: f }) }); route(); } catch (x) { fail(x); } });
    qa('.sr').forEach((b) => b.onclick = async () => { try { await api('/sounds/' + b.dataset.k, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ---- listing fields ----
  V.fields = async () => {
    const r = await api('/listing-fields');
    return `<h1>Listing fields</h1><p>These are the fields of the sell form on the website and in the Seller Bot. Built-in fields can be renamed, reordered, made optional or disabled; you can add your own.</p>
    <form id="f" class="card"><h2>Add a field</h2><label>Label</label><input id="fl" required maxlength="80"><label>Type</label><select id="ft"><option>text</option><option>textarea</option><option>email</option><option>date</option><option>number</option><option>select</option></select>
    <label>Dropdown options (one per line, only for the dropdown type)</label><textarea id="fo" rows="3"></textarea><label>Placeholder</label><input id="fp"><label>Help text</label><input id="fh"><label>Order</label><input id="fs" type="number" value="100">${chk('fr', true)}Required</span></label><div id="err" class="err"></div><button>Add field</button></form>`
      + table(['Order', 'Key', 'Label', 'Type', 'Required', 'Enabled', ''], r.map((x) => `<tr><td><input type="number" class="fi" data-id="${x.id}" data-f="sort_order" value="${x.sort_order}" style="width:70px"></td><td>${esc(x.field_key)}${x.system ? ' (built-in)' : ''}</td><td><input class="fi" data-id="${x.id}" data-f="label" value="${esc(x.label)}"></td><td>${esc(x.field_type)}</td><td><input type="checkbox" class="fi" data-id="${x.id}" data-f="required" ${x.required ? 'checked' : ''} style="width:auto"></td><td><input type="checkbox" class="fi" data-id="${x.id}" data-f="enabled" ${x.enabled ? 'checked' : ''} style="width:auto"></td><td class="row"><button class="sec fsv" data-id="${x.id}" data-p='${esc(JSON.stringify(x))}'>Save</button>${x.system ? '' : `<button class="danger fdl" data-id="${x.id}">Delete</button>`}</td></tr>`));
  };
  V.fields.bind = () => {
    q('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/listing-fields', { method: 'POST', body: { label: q('#fl').value, field_type: q('#ft').value, options: q('#fo').value, placeholder: q('#fp').value, help_text: q('#fh').value, sort_order: q('#fs').value, required: q('#fr').checked } }); route(); } catch (x) { q('#err').textContent = x.message; } };
    qa('.fsv').forEach((b) => b.onclick = async () => {
      const x = JSON.parse(b.dataset.p); const g = (f) => q(`.fi[data-id="${x.id}"][data-f="${f}"]`);
      try { await api('/listing-fields', { method: 'POST', body: { ...x, options: (x.options || []).join('\n'), label: g('label').value, sort_order: g('sort_order').value, required: g('required').checked, enabled: g('enabled').checked } }); route(); } catch (y) { fail(y); }
    });
    qa('.fdl').forEach((b) => b.onclick = async () => { if (!confirm('Delete this field?')) return; try { await api('/listing-fields/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ---- gift cards ----
  V.giftcards = async () => {
    const r = await api('/gift-cards');
    return `<h1>Gift cards</h1><p>Cards users can buy with their balance. GST is added on top of the price. Stock blank means unlimited. Without a gift card provider set up, orders are delivered manually from "Gift Card Orders".</p>
    <form id="f" class="card"><label>Brand</label><input id="gb" required><label>Name (for example "Amazon 500")</label><input id="gn" required><label>Description</label><input id="gd"><label>Price</label><input id="gpz" type="number" step="0.01" min="1" required>
    <label>Stock (blank = unlimited)</label><input id="gs" type="number" min="0"><label>Max per order</label><input id="gm" type="number" value="10"><label>Provider SKU (optional)</label><input id="gk"><label>Image</label><input id="gi" type="file" accept="image/*">${chk('ga', true)}Active</span></label><div id="err" class="err"></div><button>Add gift card</button></form>`
      + table(['Brand', 'Name', 'Price', 'Stock', 'Active', ''], r.map((x) => `<tr><td>${esc(x.brand)}</td><td>${esc(x.name)}</td><td>${money(x.price)}</td><td>${x.stock ?? 'unlimited'}</td><td>${x.active}</td><td class="row"><button class="sec gt" data-id="${x.id}" data-p='${esc(JSON.stringify(x))}'>${x.active ? 'Disable' : 'Enable'}</button><button class="danger gx" data-id="${x.id}">Delete</button></td></tr>`));
  };
  V.giftcards.bind = () => {
    q('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/gift-cards', { method: 'POST', body: fd({ brand: q('#gb').value, name: q('#gn').value, description: q('#gd').value, price: q('#gpz').value, stock: q('#gs').value, max_per_order: q('#gm').value, provider_sku: q('#gk').value, active: q('#ga').checked, image: q('#gi').files[0] }) }); route(); } catch (x) { q('#err').textContent = x.message; } };
    qa('.gt').forEach((b) => b.onclick = async () => { const x = JSON.parse(b.dataset.p); try { await api('/gift-cards', { method: 'POST', body: fd({ id: x.id, brand: x.brand, name: x.name, description: x.description || '', price: x.price, stock: x.stock ?? '', max_per_order: x.max_per_order, provider_sku: x.provider_sku || '', sort_order: x.sort_order, active: !x.active }) }); route(); } catch (y) { fail(y); } });
    qa('.gx').forEach((b) => b.onclick = async () => { if (!confirm('Delete this gift card?')) return; try { await api('/gift-cards/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };
  V.giftorders = async () => {
    const r = await api('/gift-card-orders');
    return '<h1>Gift card orders</h1>' + table(['Order', 'User', 'Card', 'Qty', 'Total (with GST)', 'Status', 'Date', ''], r.map((o) => `<tr><td>${esc(o.order_code)}</td><td>${esc(o.email)}</td><td>${esc(o.card_name)}</td><td>${o.quantity}</td><td>${money(o.total)}</td><td>${badge(o.status)}${o.error ? `<br><small>${esc(o.error)}</small>` : ''}</td><td>${new Date(o.created_at).toLocaleString()}</td><td class="row">${['pending', 'processing', 'failed'].includes(o.status) ? `<button class="sec of" data-id="${o.id}" data-q="${o.quantity}">Deliver codes</button><button class="danger orf" data-id="${o.id}">Refund</button>` : ''}</td></tr>`));
  };
  V.giftorders.bind = () => {
    qa('.of').forEach((b) => b.onclick = async () => { const codes = prompt(`Paste ${b.dataset.q} gift card code(s), one per line. Codes come from your gift card supplier. Use a single line separated by commas if your browser does not allow new lines.`); if (!codes) return; try { await api(`/gift-card-orders/${b.dataset.id}/fulfil`, { method: 'POST', body: { codes: codes.replace(/,/g, '\n') } }); route(); } catch (x) { fail(x); } });
    qa('.orf').forEach((b) => b.onclick = async () => { const reason = prompt('Refund reason'); if (!reason) return; try { await api(`/gift-card-orders/${b.dataset.id}/refund`, { method: 'POST', body: { reason } }); route(); } catch (x) { fail(x); } });
  };

  // ---- banners v2 ----
  V.banners = async () => {
    const r = await api('/banners');
    return `<h1>Announcement banners</h1><p>A banner opens as a popup once each time someone opens the website fresh. Save it as a draft, preview it, then publish.</p>
    <form id="f" class="card"><label>Title</label><input id="bt" required><label>Text (optional)</label><textarea id="bb" rows="3"></textarea><label>Image (optional)</label><input id="bi" type="file" accept="image/*"><label>Voice or audio (optional)</label><input id="ba" type="file" accept="audio/*">
    <label>Button text (optional)</label><input id="bbt"><label>Button link (https://... or /path, optional)</label><input id="bl"><label>Popup length in seconds (5 to 600)</label><input id="bs" type="number" value="60">${chk('bk', true)}Users can skip</span></label>
    <label>Show from (YYYY-MM-DD, optional)</label><input id="bf"><label>Show until (YYYY-MM-DD, optional)</label><input id="bu"><div id="err" class="err"></div><button>Save as draft</button></form>`
      + table(['Title', 'Status', 'Window', ''], r.map((x) => `<tr><td>${esc(x.title)}</td><td>${badge(x.status)}</td><td>${esc((x.starts_at || '').slice(0, 10))} to ${esc((x.ends_at || '').slice(0, 10))}</td><td class="row"><button class="sec bp" data-p='${esc(JSON.stringify(x))}'>Preview</button>${x.status === 'published' ? `<button class="sec bun" data-id="${x.id}">Unpublish</button>` : `<button class="bpub" data-id="${x.id}">Publish</button>`}<button class="danger bd" data-id="${x.id}">Delete</button></td></tr>`));
  };
  V.banners.bind = () => {
    q('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/banners', { method: 'POST', body: fd({ title: q('#bt').value, body: q('#bb').value, image: q('#bi').files[0], audio: q('#ba').files[0], button_text: q('#bbt').value, link_url: q('#bl').value, popup_seconds: q('#bs').value, skippable: q('#bk').checked, starts_at: q('#bf').value, ends_at: q('#bu').value }) }); route(); } catch (x) { q('#err').textContent = x.message; } };
    qa('.bp').forEach((b) => b.onclick = () => { const x = JSON.parse(b.dataset.p); previewBanner({ title: x.title, body: x.body, link_url: x.link_url, button_text: x.button_text, image_url: x.image_url, audio_url: x.audio_url, seconds: x.popup_seconds, skippable: x.skippable }); });
    qa('.bpub').forEach((b) => b.onclick = async () => { try { await api(`/banners/${b.dataset.id}/publish`, { method: 'POST' }); route(); } catch (x) { fail(x); } });
    qa('.bun').forEach((b) => b.onclick = async () => { try { await api(`/banners/${b.dataset.id}/unpublish`, { method: 'POST' }); route(); } catch (x) { fail(x); } });
    qa('.bd').forEach((b) => b.onclick = async () => { if (!confirm('Delete this banner?')) return; try { await api('/banners/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };
  function previewBanner(b) {
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;background:#000a;z-index:999;display:flex;align-items:center;justify-content:center;padding:16px';
    const link = b.link_url && (/^https?:\/\//i.test(b.link_url) || b.link_url.startsWith('/')) ? b.link_url : null;
    el.innerHTML = `<div class="card" style="max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:0"><p style="margin:0;padding:8px 14px;background:#fef3c7;color:#92400e">Preview only (${b.seconds || 60}s popup${b.skippable === false ? ', not skippable' : ''})</p>${b.image_url ? `<img src="${esc(b.image_url)}" style="width:100%;max-height:240px;object-fit:cover" alt="">` : ''}<div style="padding:16px"><h2>${esc(b.title)}</h2>${b.body ? `<p>${esc(b.body).replace(/\n/g, '<br>')}</p>` : ''}${b.audio_url ? `<audio controls src="${esc(b.audio_url)}"></audio>` : ''}<div class="row">${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">${esc(b.button_text || 'Open')}</a>` : ''}<button class="sec" id="pvc">Close preview</button></div></div></div>`;
    document.body.appendChild(el); el.querySelector('#pvc').onclick = () => el.remove();
  }

  // ---- legal pages ----
  V.legal = async () => {
    const r = await api('/legal-pages');
    return `<h1>Legal pages</h1><p>Shown at /legal on the website. Template text is provided; have it reviewed by a lawyer before launch. The site name is filled in automatically.</p>` + table(['Order', 'Page', 'Published', ''], r.map((x) => `<tr><td>${x.sort_order}</td><td>${esc(x.title)}<br><small>/legal/${esc(x.slug)}</small></td><td>${x.published}</td><td class="row"><button class="sec le" data-p='${esc(JSON.stringify(x))}'>Edit</button><a class="btn sec" target="_blank" href="/legal/${esc(x.slug)}">View</a></td></tr>`))
      + '<div class="card"><button id="ln">Add a new page</button></div><div id="ed"></div>';
  };
  V.legal.bind = () => {
    const open = (x) => {
      q('#ed').innerHTML = `<form id="lf" class="card"><h2>${x.slug ? 'Edit page' : 'New page'}</h2><label>Slug (a-z, 0-9, dashes)</label><input id="ls" value="${esc(x.slug || '')}" ${x.slug ? 'readonly' : ''} required><label>Title</label><input id="lt" value="${esc(x.title || '')}" required><label>Summary</label><input id="lm" value="${esc(x.summary || '')}">
      <label>Text (blank line = new paragraph; a line starting with "## " is a heading; lines starting with "- " are list items)</label><textarea id="lb" rows="14">${esc(x.body || '')}</textarea><label>Order</label><input id="lo" type="number" value="${x.sort_order ?? 100}">${chk('lp', x.published !== false)}Published</span></label><div id="err" class="err"></div><div class="row"><button>Save page</button>${x.slug ? '<button type="button" class="danger" id="ldel">Delete page</button>' : ''}</div></form>`;
      q('#ed').scrollIntoView();
      q('#lf').onsubmit = async (e) => { e.preventDefault(); try { await api('/legal-pages/' + q('#ls').value, { method: 'PUT', body: { title: q('#lt').value, summary: q('#lm').value, body: q('#lb').value, sort_order: q('#lo').value, published: q('#lp').checked } }); route(); } catch (y) { q('#err').textContent = y.message; } };
      const d = q('#ldel'); if (d) d.onclick = async () => { if (!confirm('Delete this page?')) return; try { await api('/legal-pages/' + x.slug, { method: 'DELETE' }); route(); } catch (y) { fail(y); } };
    };
    qa('.le').forEach((b) => b.onclick = () => open(JSON.parse(b.dataset.p)));
    q('#ln').onclick = () => open({});
  };

  // ---- full CSV exports ----
  V.exports = async () => `<h1>Export CSV</h1><div class="card"><h2>Complete exports</h2><p>Optional date range (YYYY-MM-DD) applies to listings, withdrawals and gift card orders.</p><label>From</label><input id="xf"><label>To</label><input id="xt"><label>Listing status (optional)</label><select id="xs"><option value="">All</option><option>pending</option><option>under_review</option><option>approved</option><option>rejected</option><option>paid</option></select>
    <div class="row">${['listings', 'withdrawals', 'giftcards', 'users'].map((w) => `<button class="sec xb" data-w="${w}">${w}</button>`).join('')}</div></div><div class="card"><h2>Payments (original export)</h2><a class="btn" href="/api/admin/export/payments">Payments</a></div>`;
  V.exports.bind = () => qa('.xb').forEach((b) => b.onclick = () => { const p = new URLSearchParams(); if (q('#xf').value) p.set('from', q('#xf').value); if (q('#xt').value) p.set('to', q('#xt').value); if (b.dataset.w === 'listings' && q('#xs').value) p.set('status', q('#xs').value); location.href = `/api/admin/export-full/${b.dataset.w}?${p}`; });

  // ---- bot / service status ----
  V.botstatus = async () => {
    const [s, p] = await Promise.all([api('/bot-status'), api('/presence').catch(() => ({ online: false }))]);
    const row = (b) => `<tr><td>${esc(b.name)}</td><td>${b.configured ? 'token set' : '<b>token missing</b>'}</td><td>${esc(b.username || '')}</td><td>${esc(b.error || b.mode || '')}</td><td>${esc(b.webhook_url || '')}</td><td>${b.pending ?? ''}</td><td>${esc(b.last_error || '')}</td></tr>`;
    return `<h1>Bot and service status</h1><p>Website URL used for links and webhooks: <b>${esc(s.website_url || 'not set')}</b> (it must be the exact https address of this site). Admin chat status: <b>${p.online ? 'online' : 'offline (users get an automatic offline reply and you answer later)'}</b></p>`
      + table(['Bot', 'Token', 'Username', 'Mode / error', 'Webhook', 'Pending', 'Last Telegram error'], [s.seller, s.support, s.notifier].filter(Boolean).map(row));
  };

  // ---- withdrawals: optional payment screenshot when marking paid ----
  V.withdrawals.bind = () => {
    qa('.rv').forEach((b) => b.onclick = async () => { try { const d = await api('/bank-accounts/' + b.dataset.id + '/reveal'); alert(Object.entries(d).map(([k, v]) => `${k}: ${v}`).join('\n')); } catch (e) { fail(e); } });
    qa('.wd').forEach((b) => b.onclick = async () => {
      const a = b.dataset.a; const id = b.dataset.id;
      if (a === 'paid') {
        const m = document.createElement('div'); m.style.cssText = 'position:fixed;inset:0;background:#000a;z-index:999;display:flex;align-items:center;justify-content:center;padding:16px';
        m.innerHTML = '<form class="card" style="max-width:420px;width:100%"><h2>Mark as paid</h2><label>Verified payment reference</label><input id="pr" required><label>Payment screenshot (optional, visible only to the user)</label><input id="pf" type="file" accept="image/*"><div id="err" class="err"></div><div class="row"><button>Confirm paid</button><button type="button" class="sec" id="px">Cancel</button></div></form>';
        document.body.appendChild(m); m.querySelector('#px').onclick = () => m.remove();
        m.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await api(`/withdrawals/${id}/paid`, { method: 'POST', body: fd({ reference: m.querySelector('#pr').value, proof: m.querySelector('#pf').files[0] }) }); m.remove(); route(); } catch (x) { m.querySelector('#err').textContent = x.message; } };
        return;
      }
      const body = {}; if (a === 'reject') { body.reason = prompt('Rejection reason'); if (!body.reason) return; }
      try { await api(`/withdrawals/${id}/${a}`, { method: 'POST', body }); route(); } catch (e) { fail(e); }
    });
  };

  // ================= release 1.2 =================
  const dtl = (d) => (d ? new Date(d).toLocaleString() : '');
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;
  add('USERS', []); add('GROWTH', [['giveaways', 'Giveaways'], ['gwinners', 'Giveaway Winners'], ['cms-blog', 'Blog Posts'], ['cms-seo', 'SEO Pages']]);
  add('SYSTEM', [['providers', 'API Providers']]);

  // ---- users: search, filters, edit, create, CSV import, bulk actions ----
  V.users = async (arg) => {
    const r = await api('/users-list' + (arg ? '?status=' + encodeURIComponent(arg) : ''));
    window.__users = r;
    return `<h1>Users</h1><div class="card row"><input id="uq" placeholder="Search name or email" style="max-width:240px"><select id="uv"><option value="">Any verification</option><option value="yes">Verified</option><option value="no">Unverified</option></select><button id="usearch">Search</button><a class="btn sec" href="/api/admin/export-full/users">Export CSV</a></div>
    <div class="card row"><b>Bulk action on selected:</b><select id="ba"><option value="verify">Mark verified</option><option value="unverify">Mark unverified</option><option value="suspend">Suspend</option><option value="activate">Activate</option></select><button id="bgo" class="sec">Apply</button></div>
    <div id="ures">${userRows(r)}</div>
    <form id="nu" class="card"><h2>Create a user</h2><p>The user has no password. They sign in by registering or using Google with the same email, and the accounts are linked.</p>${inp('nn', 'Full name')}${inp('ne', 'Email')}${chk('nv', false)}Mark email as verified</span></label><div id="nerr" class="err"></div><button>Create user</button></form>
    <form id="ci" class="card"><h2>Import users from CSV</h2><p>Columns: full_name,email,verified (yes/no),status (active/suspended). Up to 2000 rows.</p><input type="file" id="cf" accept=".csv,text/csv,text/plain"><div id="cres"></div><button>Import</button></form>`;
  };
  const userRows = (r) => table(['', 'Name', 'Email', 'Verified', 'Status', 'Listings', 'Joined', ''], r.map((u) => `<tr><td><input type="checkbox" class="us" value="${u.id}" style="width:auto"></td><td>${esc(u.full_name)}</td><td>${esc(u.email)}<br><small>${esc(u.auth_provider || '')}</small></td><td>${u.email_verified ? 'Yes' : 'No'}</td><td>${badge(u.status)}</td><td>${u.listings}</td><td>${new Date(u.created_at).toLocaleDateString()}</td><td class="row"><button class="sec ue" data-id="${u.id}">Edit</button><button class="sec uw" data-id="${u.id}">Wallet and activity</button></td></tr>`));
  V.users.bind = () => {
    const wire = () => {
      qa('.ue').forEach((b) => b.onclick = async () => {
        const p = await api(`/users/${b.dataset.id}/profile`); const m = document.createElement('div'); m.style.cssText = 'position:fixed;inset:0;background:#000a;z-index:999;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto';
        m.innerHTML = `<form class="card" style="max-width:440px;width:100%"><h2>Edit user</h2>${p.has_avatar ? `<img src="/api/admin/users/${p.id}/avatar" width="72" height="72" style="border-radius:50%;object-fit:cover" alt="">` : ''}${inp('ef', 'Full name', p.full_name)}${inp('ee', 'Email', p.email)}${inp('ep', 'Phone', p.phone || '')}${chk('ev', p.email_verified)}Email verified</span></label><label>Admin note (private)</label><textarea id="en" rows="3">${esc(p.admin_note || '')}</textarea>
          <div class="err" id="eerr"></div><div class="row"><button>Save</button><button type="button" class="sec" id="ex">Cancel</button></div></form>`;
        document.body.appendChild(m); m.querySelector('#ex').onclick = () => m.remove();
        m.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await api(`/users/${p.id}`, { method: 'PUT', body: { full_name: m.querySelector('#ef').value, email: m.querySelector('#ee').value, phone: m.querySelector('#ep').value, admin_note: m.querySelector('#en').value, email_verified: m.querySelector('#ev').checked } }); m.remove(); route(); } catch (x) { m.querySelector('#eerr').textContent = x.message; } };
      });
      qa('.uw').forEach((b) => b.onclick = async () => {
        const id = b.dataset.id; const d = await api('/users/' + id); const act = prompt(`${d.user.full_name} <${d.user.email}>\nAvailable ${d.wallet.available} | Hold ${d.wallet.hold} | Lifetime ${d.wallet.lifetime}\nListings: ${d.listings.length}\n\nType: credit, debit, suspend, activate, ban or timeline`);
        try {
          if (act === 'credit' || act === 'debit') { const amount = prompt('Amount'); const reason = amount && prompt('Reason (required)'); if (amount && reason) { await api(`/users/${id}/balance`, { method: 'POST', body: { amount, reason, direction: act } }); alert('Done'); route(); } }
          else if (['suspend', 'activate', 'ban'].includes(act)) { const reason = prompt('Reason'); await api(`/users/${id}/status`, { method: 'POST', body: { status: act === 'suspend' ? 'suspended' : act === 'ban' ? 'banned' : 'active', reason } }); route(); }
          else if (act === 'timeline') { const t = await api(`/users/${id}/timeline`); alert(t.map((x) => `${dtl(x.created_at)} [${x.kind}] ${x.detail}`).join('\n') || 'No activity'); }
        } catch (x) { fail(x); }
      });
    };
    wire();
    q('#usearch').onclick = async () => { const p = new URLSearchParams(); if (q('#uq').value) p.set('q', q('#uq').value); if (q('#uv').value) p.set('verified', q('#uv').value); q('#ures').innerHTML = userRows(await api('/users-list?' + p)); wire(); };
    q('#bgo').onclick = async () => { const ids = qa('.us:checked').map((c) => c.value); if (!ids.length) return alert('Select users first'); try { const r = await api('/users/bulk-action', { method: 'POST', body: { ids, action: q('#ba').value } }); alert(`${r.updated} user(s) updated`); route(); } catch (x) { fail(x); } };
    q('#nu').onsubmit = async (e) => { e.preventDefault(); try { await api('/users', { method: 'POST', body: { full_name: q('#nn').value, email: q('#ne').value, email_verified: q('#nv').checked } }); route(); } catch (x) { q('#nerr').textContent = x.message; } };
    q('#ci').onsubmit = async (e) => { e.preventDefault(); const f = q('#cf').files[0]; if (!f) return alert('Choose a CSV file'); try { const r = await api('/users/bulk', { method: 'POST', body: { csv: await f.text() } }); q('#cres').innerHTML = `<p>Created ${r.created}, skipped ${r.skipped}, errors ${r.errors.length}</p>${r.errors.slice(0, 20).map((x) => `<p class="err">Row ${x.row}: ${esc(x.error)}</p>`).join('')}`; } catch (x) { fail(x); } };
  };

  // ---- analytics ----
  const spark = (rows, color) => { const w = 300; const h = 70; const max = Math.max(1, ...rows.map((r) => r.v)); const bw = w / rows.length; return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="70" preserveAspectRatio="none" role="img">${rows.map((r, i) => `<rect x="${i * bw + 0.5}" y="${h - (r.v / max) * (h - 4)}" width="${Math.max(1, bw - 1.5)}" height="${(r.v / max) * (h - 4)}" fill="${color}" rx="1"><title>${r.day}: ${r.v}</title></rect>`).join('')}</svg>`; };
  V.analytics = async (arg) => {
    const days = Number(arg) || 30; const a = await api('/analytics-full?days=' + days); const t = a.totals;
    const sum = (rows) => rows.reduce((s, r) => s + r.v, 0);
    const stat = (l, v) => `<div class="card"><small>${l}</small><h2>${v}</h2></div>`;
    const chart = (l, rows, c, m) => `<div class="card"><b>${l}</b> <small>${m ? money(sum(rows)) : sum(rows)} in ${days} days</small>${spark(rows, c)}</div>`;
    return `<h1>Analytics</h1><div class="row">${[7, 30, 90, 365].map((d) => `<a class="btn ${d === days ? '' : 'sec'}" href="#/analytics-${d}">${d} days</a>`).join('')}</div>
    <div class="grid">${stat('Users', t.users)}${stat('Verified', t.verified)}${stat('Telegram linked', t.telegram_linked)}${stat('Listings', t.listings)}${stat('Approved', t.approved)}${stat('Approval rate', a.approval_rate + '%')}${stat('Earnings paid to users', money(t.earnings))}${stat('Withdrawn', money(t.withdrawn))}${stat('GST collected', money(t.gst_collected))}${stat('Platform fees', money(t.platform_fees))}${stat('RBI fees', money(t.rbi_fees))}${stat('Gift card sales', money(t.giftcard_sales))}${stat('Provider fees', money(t.provider_fees))}${stat('Pending withdrawals', t.pending_withdrawals)}${stat('Open tickets', t.open_tickets)}</div>
    <div class="grid">${chart('Sign-ups', a.signups, '#3b82f6')}${chart('Listings submitted', a.listings, '#22c55e')}${chart('Listings approved', a.approved, '#16a34a')}${chart('Paid out', a.paid_out, '#f59e0b', true)}${chart('Gift card sales', a.giftcards, '#a855f7', true)}</div>
    <h2>Top sellers</h2>${table(['Name', 'Email', 'Approved', 'Earned'], a.top_sellers.map((s) => `<tr><td>${esc(s.full_name)}</td><td>${esc(s.email)}</td><td>${s.listings}</td><td>${money(s.earned)}</td></tr>`))}
    <div class="grid"><div>${table(['Category', 'Listings'], a.top_categories.map((c) => `<tr><td>${esc(c.category_code)}</td><td>${c.listings}</td></tr>`))}</div><div>${table(['Rejection reason', 'Count'], a.rejection_reasons.map((c) => `<tr><td>${esc(c.reason)}</td><td>${c.n}</td></tr>`))}</div></div>`;
  };

  // ---- providers ----
  const PROV = { giftcard: ['Gift card supplier', { purchase: '/orders' }, 'Request body: {sku, quantity, reference}. Response must contain the codes array (field name below).', { codes: 'codes', ref: 'reference' }],
    payout: ['Automatic payout', { payout: '/payouts' }, 'Request body: {reference, amount, currency, method, name, vpa | account_number+ifsc+bank_name}. Response must confirm success.', { success: 'success', ref: 'reference' }],
    upi_verify: ['UPI ID and name check', { verify: '/vpa/verify' }, 'Request body: {vpa}. Response should contain the account name and a valid flag.', { valid: 'valid', name: 'name' }] };
  V.providers = async () => {
    const list = await api('/providers');
    return `<h1>API providers</h1><p>Connect any provider by entering its base URL, endpoint paths and API key (taken from the provider's own documentation and dashboard). The key is stored encrypted and is never shown again. Without a provider, gift cards are delivered manually, payouts are marked paid by an admin, and UPI IDs get a format check only.</p>`
      + list.map((p) => { const d = PROV[p.kind]; const c = p.config || {}; return `<form class="card pv" data-k="${p.kind}"><h2>${d[0]}</h2><p><small>${d[2]}</small></p>${chk('en-' + p.kind, p.enabled)}Enabled</span></label>${inp('nm-' + p.kind, 'Provider name', p.name)}${inp('bu-' + p.kind, 'Base URL (https://...)', p.base_url)}<label>API key ${p.has_key ? '(saved, leave blank to keep)' : ''}</label><input type="password" id="ak-${p.kind}" autocomplete="off">
        ${Object.entries(d[1]).map(([op, def]) => inp(`pa-${p.kind}-${op}`, `Path for "${op}"`, (c.paths || {})[op] || def)).join('')}${inp('ah-' + p.kind, 'Auth header name', c.auth_header || 'Authorization')}${inp('ap-' + p.kind, 'Auth value prefix', c.auth_prefix ?? 'Bearer ')}
        ${Object.entries(d[3]).map(([k, def]) => inp(`mp-${p.kind}-${k}`, `Response field for "${k}" (dot path)`, (c.map || {})[k] || def)).join('')}<div class="err" id="pe-${p.kind}"></div><div class="row"><button>Save</button>${p.kind === 'upi_verify' ? '<button type="button" class="sec" id="upt">Test a UPI ID</button>' : ''}</div></form>`; }).join('');
  };
  V.providers.bind = () => {
    qa('form.pv').forEach((f) => { const k = f.dataset.k; const d = PROV[k]; f.onsubmit = async (e) => {
      e.preventDefault();
      const config = { paths: Object.fromEntries(Object.keys(d[1]).map((op) => [op, q(`#pa-${k}-${op}`).value])), auth_header: q('#ah-' + k).value, auth_prefix: q('#ap-' + k).value, map: Object.fromEntries(Object.keys(d[3]).map((m) => [m, q(`#mp-${k}-${m}`).value])) };
      try { await api('/providers/' + k, { method: 'PUT', body: { name: q('#nm-' + k).value, base_url: q('#bu-' + k).value, api_key: q('#ak-' + k).value || undefined, enabled: q('#en-' + k).checked, config } }); alert('Saved'); route(); } catch (x) { q('#pe-' + k).textContent = x.message; }
    }; });
    const t = q('#upt'); if (t) t.onclick = async () => { const v = prompt('UPI ID to test'); if (!v) return; try { const r = await api('/providers/upi_verify/test', { method: 'POST', body: { vpa: v } }); alert(JSON.stringify(r, null, 2)); } catch (x) { fail(x); } };
  };

  // ---- giveaways ----
  const DT = (d) => { const x = new Date(d); const p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
  const gForm = (g = {}, crit) => `<form id="gf" class="card"><h2>${g.id ? 'Edit giveaway' : 'New giveaway'}</h2>${inp('gt', 'Title', g.title || '')}<label>Description</label><textarea id="gd" rows="2">${esc(g.description || '')}</textarea>
    <label>Period</label><select id="gp">${['daily', 'weekly', 'monthly', 'custom'].map((p) => `<option ${g.period === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
    <label>How users win</label><select id="gc">${Object.entries(crit).map(([k, l]) => `<option value="${k}" ${g.criteria === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${inp('gg', 'Target (number of services, amount or referrals; ignored for leaderboard)', g.target ?? 1, 'type="number" step="0.01"')}${inp('gw', 'Number of winners', g.winners_count ?? 1, 'type="number" min="1"')}
    ${inp('gs', 'Starts (leave blank for the current day, week or month)', g.starts_at ? DT(g.starts_at) : '', 'type="datetime-local"')}${inp('ge', 'Ends', g.ends_at ? DT(g.ends_at) : '', 'type="datetime-local"')}
    ${inp('gpt', 'Prize title', g.prize_title || '')}<label>Prize description</label><textarea id="gpd" rows="2">${esc(g.prize_description || '')}</textarea><label>Prize image</label><input type="file" id="gi" accept="image/*">
    <label>Details the winner must give (one per line: Label|type|optional; types text, textarea, phone, pincode, email)</label><textarea id="gf2" rows="4">${esc((g.winner_fields || []).map((f) => `${f.label}|${f.type}${f.required === false ? '|optional' : ''}`).join('\n') || 'Full name\nDelivery address|textarea\nPhone|phone')}</textarea>
    ${chk('gr', g.require_photo)}Require a photo from the winner</span></label><label>Status</label><select id="gst">${['draft', 'active', 'cancelled'].map((s) => `<option ${g.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><div id="gerr" class="err"></div><div class="row"><button>${g.id ? 'Save' : 'Create'}</button>${g.id ? '<button type="button" class="sec" id="gx">Cancel</button>' : ''}</div></form>`;
  V.giveaways = async () => {
    const [r, presets] = await Promise.all([api('/giveaways'), api('/giveaway-presets')]);
    window.__gw = r.rows; window.__crit = r.criteria;
    return `<h1>Giveaways</h1><div id="gform">${gForm({}, r.criteria)}</div>
    <div class="card"><h2>Quick create from ${presets.length} templates</h2><select id="pr">${presets.map((p, i) => `<option value="${i}">${esc(p.title)} (${p.winners_count || 1} winner)</option>`).join('')}</select>${inp('prz', 'Prize title', 'Prize')}<button id="prgo" class="sec">Create draft from template</button></div>`
      + table(['Title', 'Type', 'Window', 'Status', 'Winners', ''], r.rows.map((g) => `<tr><td>${esc(g.title)}<br><small>${esc(g.prize_title)}</small></td><td>${esc(g.period)} / ${esc(g.criteria)} ${g.criteria === 'leaderboard' ? '' : g.target}</td><td><small>${dtl(g.starts_at)}<br>${dtl(g.ends_at)}</small></td><td>${badge(g.status)}</td><td>${g.winners}</td><td class="row"><button class="sec gst" data-id="${g.id}">Standings</button><button class="sec ged" data-id="${g.id}">Edit</button>${g.status !== 'ended' && g.status !== 'cancelled' ? `<button class="gfin" data-id="${g.id}">Pick winners</button>` : ''}<button class="danger gdl" data-id="${g.id}">Delete</button></td></tr>`));
  };
  V.giveaways.bind = () => {
    const submit = (id) => async (e) => {
      e.preventDefault();
      try { await api(id ? '/giveaways/' + id : '/giveaways', { method: id ? 'PUT' : 'POST', body: fd({ title: q('#gt').value, description: q('#gd').value, period: q('#gp').value, criteria: q('#gc').value, target: q('#gg').value, winners_count: q('#gw').value, starts_at: q('#gs').value ? new Date(q('#gs').value).toISOString() : '', ends_at: q('#ge').value ? new Date(q('#ge').value).toISOString() : '', prize_title: q('#gpt').value, prize_description: q('#gpd').value, image: q('#gi').files[0], winner_fields: q('#gf2').value, require_photo: q('#gr').checked, status: q('#gst').value }) }); route(); } catch (x) { q('#gerr').textContent = x.message; }
    };
    q('#gf').onsubmit = submit(null);
    q('#prgo').onclick = async () => { try { await api('/giveaways/from-preset', { method: 'POST', body: { index: q('#pr').value, prize_title: q('#prz').value } }); route(); } catch (x) { fail(x); } };
    qa('.ged').forEach((b) => b.onclick = () => { const g = window.__gw.find((x) => x.id === b.dataset.id); q('#gform').innerHTML = gForm(g, window.__crit); q('#gf').onsubmit = submit(g.id); q('#gx').onclick = () => route(); q('#gform').scrollIntoView(); });
    qa('.gst').forEach((b) => b.onclick = async () => { const s = await api(`/giveaways/${b.dataset.id}/standings`); alert(s.slice(0, 40).map((r) => `#${r.rank} ${r.full_name} <${r.email}> score ${r.score}${r.qualifies ? ' (qualifies)' : ''}`).join('\n') || 'No entries yet'); });
    qa('.gfin').forEach((b) => b.onclick = async () => { if (!confirm('Pick winners now? This ends the giveaway and cannot be undone.')) return; try { const r = await api(`/giveaways/${b.dataset.id}/finalize`, { method: 'POST' }); alert(`${r.winners} winner(s) picked out of ${r.qualified_total} entrants`); route(); } catch (x) { fail(x); } });
    qa('.gdl').forEach((b) => b.onclick = async () => { if (!confirm('Delete this giveaway?')) return; try { await api('/giveaways/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };
  V.gwinners = async () => {
    const [r, gl] = await Promise.all([api('/giveaway-winners'), api('/giveaways')]);
    return `<h1>Giveaway winners</h1><div class="row"><a class="btn sec" href="/api/admin/export-giveaway-winners">Export CSV</a></div><div class="card"><h3>Add a winner manually</h3><label>Giveaway</label><select id="wg">${gl.rows.map((g) => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</select>${inp('we', 'User email')}<button id="wadd" class="sec">Add winner</button></div>`
      + table(['Giveaway', 'Winner', 'Status', 'Details', ''], r.map((w) => `<tr><td>${esc(w.title)}<br><small>${esc(w.prize_title)} #${w.position}</small></td><td>${esc(w.full_name)}<br><small>${esc(w.email)}</small></td><td>${badge(w.status)}${w.reject_reason ? `<br><small>${esc(w.reject_reason)}</small>` : ''}</td><td><small>${Object.entries(w.details || {}).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join('<br>')}</small>${w.has_photo ? `<br><a href="/api/admin/giveaway-winners/${w.id}/photo" target="_blank" rel="noopener">Photo</a>` : ''}</td>
      <td class="row"><select class="wst" data-id="${w.id}">${['awaiting_details', 'details_submitted', 'accepted', 'rejected', 'shipped', 'received'].map((s) => `<option ${s === w.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="sec wsv" data-id="${w.id}">Update</button><button class="sec wpub" data-id="${w.id}" data-v="${w.show_public ? 0 : 1}">${w.show_public ? 'Hide from wall' : 'Show on wall'}</button></td></tr>`));
  };
  V.gwinners.bind = () => {
    q('#wadd').onclick = async () => { try { await api(`/giveaways/${q('#wg').value}/winners`, { method: 'POST', body: { email: q('#we').value } }); route(); } catch (x) { fail(x); } };
    qa('.wsv').forEach((b) => b.onclick = async () => { const status = q(`.wst[data-id="${b.dataset.id}"]`).value; const body = { status }; if (status === 'rejected') { body.reject_reason = prompt('Reason shown to the winner'); if (!body.reject_reason) return; } else { const n = prompt('Note for the winner (optional)'); if (n) body.admin_note = n; } try { await api('/giveaway-winners/' + b.dataset.id, { method: 'PUT', body }); route(); } catch (x) { fail(x); } });
    qa('.wpub').forEach((b) => b.onclick = async () => { try { await api('/giveaway-winners/' + b.dataset.id, { method: 'PUT', body: { show_public: b.dataset.v === '1' } }); route(); } catch (x) { fail(x); } });
  };

  // ---- CMS: blog posts and SEO pages ----
  V.cms = async (arg) => {
    const kind = arg === 'seo' ? 'seo' : 'blog'; const r = await api('/cms?kind=' + kind); window.__cms = r; window.__cmsKind = kind;
    return `<h1>${kind === 'blog' ? 'Blog posts' : 'SEO pages'}</h1><p>${kind === 'blog' ? 'Published at /blog/your-slug.' : 'Published at /p/your-slug. Use these for keyword landing pages.'} Pages are rendered on the server so search engines can read them, and /sitemap.xml lists them automatically.</p><div id="cform"></div><button id="cnew">New ${kind === 'blog' ? 'post' : 'page'}</button>`
      + table(['Title', 'Slug', 'Status', 'Updated', ''], r.map((p) => `<tr><td>${esc(p.title)}</td><td>/${kind === 'blog' ? 'blog' : 'p'}/${esc(p.slug)}</td><td>${badge(p.status)}</td><td>${dtl(p.updated_at)}</td><td class="row"><button class="sec ce" data-id="${p.id}">Edit</button>${p.status === 'published' ? `<a class="btn sec" target="_blank" href="/${kind === 'blog' ? 'blog' : 'p'}/${esc(p.slug)}">View</a>` : ''}<button class="danger cd" data-id="${p.id}">Delete</button></td></tr>`));
  };
  V.cms.bind = () => {
    const kind = window.__cmsKind;
    const open = (p = {}) => {
      q('#cform').innerHTML = `<form id="cf2" class="card"><h2>${p.id ? 'Edit' : 'New'}</h2>${inp('ct', 'Title', p.title || '')}${inp('cs', 'Slug (blank = from title)', p.slug || '')}${inp('cx', 'Short summary', p.excerpt || '')}<label>Body (blank line = new paragraph, "## " heading, "- " list items; {{SITE}} = site name)</label><textarea id="cb" rows="16">${esc(p.body || '')}</textarea>
        <label>Cover image (optional)</label><input type="file" id="cv" accept="image/*">${inp('cmt', 'SEO title (up to 70 characters)', p.meta_title || '', 'maxlength=70')}${inp('cmd', 'SEO description (up to 170 characters)', p.meta_description || '', 'maxlength=170')}${inp('ck', 'Keywords (comma separated)', p.keywords || '')}
        <label>Status</label><select id="cst"><option ${p.status !== 'published' ? 'selected' : ''}>draft</option><option ${p.status === 'published' ? 'selected' : ''}>published</option></select><div id="cerr" class="err"></div><button>Save</button></form>`;
      q('#cf2').onsubmit = async (e) => { e.preventDefault(); try { await api('/cms', { method: 'POST', body: fd({ id: p.id, kind, title: q('#ct').value, slug: q('#cs').value, excerpt: q('#cx').value, body: q('#cb').value, cover: q('#cv').files[0], meta_title: q('#cmt').value, meta_description: q('#cmd').value, keywords: q('#ck').value, status: q('#cst').value }) }); route(); } catch (x) { q('#cerr').textContent = x.message; } };
      q('#cform').scrollIntoView();
    };
    q('#cnew').onclick = () => open();
    qa('.ce').forEach((b) => b.onclick = () => open(window.__cms.find((x) => x.id === b.dataset.id)));
    qa('.cd').forEach((b) => b.onclick = async () => { if (!confirm('Delete this page?')) return; try { await api('/cms/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ---- auto payout button on withdrawals ----
  const _wb = V.withdrawals.bind;
  V.withdrawals.bind = () => {
    _wb();
    qa('.wd[data-a="paid"]').forEach((b) => {
      const a = document.createElement('button'); a.className = 'sec'; a.textContent = 'Pay via API'; a.onclick = async () => {
        if (!confirm('Send this payout through the configured payout provider?')) return;
        try { const r = await api(`/withdrawals/${b.dataset.id}/auto-pay`, { method: 'POST', body: {} }); alert('Paid. Reference: ' + r.reference); route(); } catch (x) { fail(x); }
      };
      b.parentNode.insertBefore(a, b.nextSibling);
    });
  };
})();
