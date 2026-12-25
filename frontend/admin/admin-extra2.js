'use strict';
// Admin additions, release 1.4 (loaded after admin-extra.js): gift card withdrawals, gift card providers, provider tests and call log.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;
  const chk = (id, on, text) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>${text}</span></label>`;
  const add = (group, items) => { const g = MENU.find((m) => m[0] === group); if (g) g[1].push(...items); else MENU.push([group, items]); };
  add('FINANCE', [['giftwd', 'Gift Card Withdrawals'], ['gcproviders', 'Gift Card Providers']]);

  // ---- settings + product mapping + requests ----
  V.giftwd = async (arg) => {
    const st = arg || '';
    const [s, prods, provs, list] = await Promise.all([api('/giftwd/settings'), api('/giftwd/products'), api('/gc-providers'), api('/giftwd' + (st ? `?status=${st}` : ''))]);
    window.__gwp = provs;
    const tabs = ['', 'pending', 'processing', 'completed', 'rejected', 'refunded'].map((x) => `<a href="#/giftwd${x ? '/' + x : ''}" class="${st === x ? 'active' : ''}" style="margin-right:12px">${x ? x[0].toUpperCase() + x.slice(1) : 'All'}</a>`).join('');
    return `<h1>Gift card withdrawals</h1>
    <form id="gws" class="card"><h2>Settings</h2>${chk('gwe', s.enabled, 'Gift card withdrawal enabled')}
      ${inp('gwmin', 'Minimum amount (card value)', s.min, 'type="number" step="0.01" min="1"')}${inp('gwmax', 'Maximum amount (card value)', s.max, 'type="number" step="0.01" min="1"')}
      <label>Processing mode</label><select id="gwm"><option value="manual" ${s.mode === 'manual' ? 'selected' : ''}>Manual (admin enters codes)</option><option value="automatic" ${s.mode === 'automatic' ? 'selected' : ''}>Automatic (through the provider set on each gift card)</option></select>
      ${inp('gwff', 'Processing fee, flat amount', s.fee_flat, 'type="number" step="0.01" min="0"')}${inp('gwfp', 'Processing fee, percent', s.fee_percent, 'type="number" step="0.01" min="0" max="50"')}
      <div id="gwerr" class="err"></div><button>Save settings</button></form>
    <div class="card"><h2>Gift cards available for withdrawal</h2><p><small>Brands and denominations come from Finance &gt; Gift Cards. Choose which ones users can withdraw to, and which provider fulfils them. Without a provider the request is handled manually.</small></p>`
      + table(['Brand', 'Name', 'Value', 'Active', 'Withdrawable', 'Provider', 'Provider SKU', ''], prods.map((p) => `<tr><td>${esc(p.brand)}</td><td>${esc(p.name)}</td><td>${money(p.price)}</td><td>${p.active}</td>
        <td><input type="checkbox" class="pw" data-id="${p.id}" ${p.for_withdrawal ? 'checked' : ''} style="width:auto"></td>
        <td><select class="pp" data-id="${p.id}"><option value="">Manual</option>${provs.map((x) => `<option value="${x.id}" ${p.provider_id === x.id ? 'selected' : ''}>${esc(x.name)}${x.enabled ? '' : ' (off)'}</option>`).join('')}</select></td>
        <td><input class="ps" data-id="${p.id}" value="${esc(p.provider_sku || '')}" style="min-width:110px"></td><td><button class="sec pv" data-id="${p.id}">Save</button></td></tr>`)) + `</div>
    <h2>Requests</h2><p>${tabs}</p>`
      + table(['Order ID', 'User', 'Gift card', 'Qty', 'Value', 'Fee', 'Mode', 'Status', 'Date', 'Actions'], list.map((w) => `<tr><td><span class="mono">${esc(w.code)}</span></td><td>${esc(w.email)}</td><td>${esc(w.card_name)}</td><td>${w.quantity}</td><td>${money(w.value)}</td><td>${money(w.fee)}</td><td>${esc(w.mode)}${w.provider_name ? `<br><small>${esc(w.provider_name)}</small>` : ''}</td>
        <td>${badge(w.status)}${w.provider_state && w.status !== 'completed' ? `<br><small>provider: ${esc(w.provider_state)}${w.attempts ? ` (${w.attempts} attempt${w.attempts > 1 ? 's' : ''})` : ''}</small>` : ''}${w.error ? `<br><small>${esc(w.error)}</small>` : ''}${w.rejection_reason ? `<br><small>${esc(w.rejection_reason)}</small>` : ''}</td><td>${new Date(w.created_at).toLocaleString()}</td>
        <td class="row">${['pending', 'processing'].includes(w.status) && w.provider_state !== 'inflight' ? `${w.status === 'pending' ? `<button class="sec ga" data-a="processing" data-id="${w.id}">Processing</button>` : ''}<button class="ga" data-a="complete" data-id="${w.id}" data-q="${w.quantity}" data-u="${w.provider_state || ''}">Enter code</button>${w.provider_state === 'pending_provider' ? `<button class="sec ga" data-a="provider_status" data-id="${w.id}">Check status</button>` : (w.mode === 'automatic' && w.provider_name ? `<button class="sec ga" data-a="provider" data-id="${w.id}" data-u="${w.provider_state || ''}">Send to provider</button>` : '')}<button class="danger ga" data-a="reject" data-id="${w.id}">Reject</button><button class="danger ga" data-a="refund" data-id="${w.id}">Refund</button>` : '-'}</td></tr>`));
  };
  V.giftwd.bind = () => {
    q('#gws').onsubmit = async (e) => { e.preventDefault(); try { await api('/giftwd/settings', { method: 'PUT', body: { enabled: q('#gwe').checked, min: q('#gwmin').value, max: q('#gwmax').value, mode: q('#gwm').value, fee_flat: q('#gwff').value, fee_percent: q('#gwfp').value } }); alert('Saved'); route(); } catch (x) { q('#gwerr').textContent = x.message; } };
    qa('.pv').forEach((b) => b.onclick = async () => { const id = b.dataset.id; try { await api('/giftwd/products/' + id, { method: 'PUT', body: { for_withdrawal: q(`.pw[data-id="${id}"]`).checked, provider_id: q(`.pp[data-id="${id}"]`).value || null, provider_sku: q(`.ps[data-id="${id}"]`).value } }); alert('Saved'); } catch (x) { fail(x); } });
    qa('.ga').forEach((b) => b.onclick = async () => {
      const a = b.dataset.a; const body = {};
      const pend = b.dataset.u === 'pending_provider' || (b.closest('tr') && /provider: pending_provider/.test(b.closest('tr').textContent));
      if ((a === 'complete' || a === 'reject' || a === 'refund') && pend) { if (!confirm('The provider accepted this order and is still processing it. Doing this by hand can cause a double issue or a wrong refund. Use "Check status" first. Force anyway?')) return; body.force = true; }
      if (a === 'complete') {
        if (b.dataset.u === 'unknown' && !confirm('The provider did not answer earlier, so a card may already have been issued. Check with the provider first. Continue?')) return;
        const c = prompt(`Enter ${b.dataset.q} gift card code(s), one per line as CODE or CODE|PIN. Use ; between codes if your browser has one input line. Never type account passwords or OTPs.`); if (!c) return; body.codes = c.replace(/;/g, '\n');
      } else if (a === 'provider') { if (b.dataset.u === 'unknown' && !confirm('The earlier call timed out. Retrying uses the same reference so a correct provider will not issue twice, but confirm that in the provider docs. Continue?')) return; }
      else if (a === 'reject' || a === 'refund') { const r = prompt(a === 'reject' ? 'Reason for rejecting (shown to the user)' : 'Reason for the refund (shown to the user)'); if (!r) return; body.reason = r; }
      try { await api(`/giftwd/${b.dataset.id}/${a}`, { method: 'POST', body }); route(); } catch (x) { fail(x); }
    });
  };

  // ---- gift card providers ----
  const AUTH = [['header', 'Custom header (name + prefix)'], ['bearer', 'Bearer token'], ['basic', 'Basic (key stored as user:password)'], ['query', 'Query parameter'], ['oauth_client', 'OAuth client credentials (key stored as client_id:client_secret)'], ['none', 'No authentication']];
  const ta = (id, label, v = '', ph = '') => `<label>${label}</label><textarea id="${id}" rows="3" placeholder="${esc(ph)}" style="width:100%;font-family:ui-monospace,monospace">${esc(v)}</textarea>`;
  const kvText = (o) => Object.entries(o || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
  const kvParse = (t) => Object.fromEntries(String(t || '').split(/\r?\n/).map((l) => l.split(/:(.*)/s)).filter((a) => a[0] && a[1] !== undefined).map((a) => [a[0].trim(), a[1].trim()]));
  const provForm = (p = {}, presets = []) => { const c = p.config || {}; const k = p.id || 'new';
    const pick = p.id ? '' : `<label>Start from a provider</label><select id="ps-new"><option value="">Custom (fill everything yourself)</option>${presets.map((x) => `<option value="${x.id}">${esc(x.name)} - ${x.status === 'partial' ? 'partly pre-filled from public docs' : x.status === 'not_confirmed' ? 'gift card API not confirmed' : 'documentation needed'}</option>`).join('')}</select><div id="ps-note" class="card" style="display:none"></div>`;
    return `<form class="card gp" data-id="${p.id || ''}"><h2>${p.id ? esc(p.name) : 'Add a gift card provider'}</h2>${pick}${inp(`n-${k}`, 'Provider name', p.name || '')}${inp(`u-${k}`, 'Base URL (https://... from the provider documentation)', p.base_url || '')}
    <label>API key ${p.has_key ? '(saved, leave blank to keep)' : ''}</label><input type="password" id="k-${k}" autocomplete="off">
    <label>Authentication method</label><select id="at-${k}">${AUTH.map(([v, l]) => `<option value="${v}" ${(c.auth_type || 'header') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${inp(`ah-${k}`, 'Header name (custom header only)', c.auth_header || 'Authorization')}${inp(`ap-${k}`, 'Header value prefix (custom header only)', c.auth_prefix ?? 'Bearer ')}${inp(`qp-${k}`, 'Query parameter name (query only)', c.query_param || 'api_key')}
    ${inp(`pp-${k}`, 'Purchase endpoint path (POST)', (c.paths || {}).purchase || '', 'placeholder="/orders"')}${inp(`pt-${k}`, 'Connection test path (optional, GET)', (c.paths || {}).test || '')}${inp(`pq-${k}`, 'Order status path (GET, use {reference}) for providers that finish orders later', (c.paths || {}).status || '')}
    ${ta(`bt-${k}`, 'Request body template (JSON). Placeholders: {{sku}} {{brand}} {{quantity}} {{unit_value}} {{amount}} {{reference}} {{request_id}}; add |number for numbers', c.body_template || '', '{"productId":"{{sku}}","referenceId":"{{reference}}","quantity":"{{quantity|number}}"}')}
    ${ta(`xh-${k}`, 'Extra headers (one per line, Name: value; {{request_id}} allowed)', kvText(c.extra_headers))}
    ${inp(`ot-${k}`, 'OAuth token URL (full https URL, or leave blank to use base URL + token path below)', (c.oauth || {}).token_url || '')}${inp(`op-${k}`, 'OAuth token path', (c.oauth || {}).token_path || '')}${inp(`of-${k}`, 'OAuth token field in the answer', (c.oauth || {}).token_field || 'access_token')}${ta(`ox-${k}`, 'OAuth extra fields (Name: value per line, e.g. audience)', kvText((c.oauth || {}).extra))}
    ${inp(`ss-${k}`, 'Response field with the order status (dot path, optional)', (c.map || {}).status || '')}${inp(`sv1-${k}`, 'Status values meaning success (comma separated)', (c.status || {}).success || '')}${inp(`sv2-${k}`, 'Status values meaning still processing', (c.status || {}).pending || '')}${inp(`sv3-${k}`, 'Status values meaning failed', (c.status || {}).failed || '')}
    ${inp(`cf-${k}`, 'Field name of the code inside each item', (c.map || {}).code_field || 'code')}${inp(`pf-${k}`, 'Field name of the PIN inside each item', (c.map || {}).pin_field || 'pin')}
    ${inp(`mc-${k}`, 'Response field holding the codes (dot path)', (c.map || {}).codes || 'codes')}${inp(`mr-${k}`, 'Response field for provider reference (dot path)', (c.map || {}).ref || 'reference')}${inp(`ms-${k}`, 'Response field confirming success (optional, dot path)', (c.map || {}).success || '')}
    ${inp(`to-${k}`, 'Timeout (ms)', c.timeout_ms || 15000, 'type="number" min="1000" max="60000"')}${inp(`rt-${k}`, 'Retries on failure (0-2)', c.retries || 0, 'type="number" min="0" max="2"')}${chk(`rs-${k}`, c.retry_safe, 'Provider ignores duplicate references (needed for retries)')}
    ${chk(`en-${k}`, p.enabled, 'Enabled')}<div class="err" id="e-${k}"></div><div class="row"><button>Save</button>${p.id ? `<button type="button" class="sec gtest" data-id="${p.id}">Test connection</button><button type="button" class="danger gdel" data-id="${p.id}">Delete</button>` : ''}</div></form>`; };
  V.gcproviders = async () => {
    const [list, log, presets] = await Promise.all([api('/gc-providers'), api('/provider-log'), api('/gc-presets')]); window.__gcpresets = presets;
    return `<h1>Gift card providers</h1><p>Add every supplier you work with. Use only what the provider's own documentation says: base URL, endpoint path, authentication and the response field that holds the codes. Credentials are stored encrypted and are never shown again. Request body sent: {sku, quantity, reference}. A gift card is marked completed only after a valid provider response.</p>
    ${list.map((x) => provForm(x)).join('')}${provForm({}, presets)}<div class="card"><h2>Provider directory</h2><p><small>Websites and documentation of the suppliers you listed. Get API credentials from them.</small></p>${presets.map((x) => `<div><b>${esc(x.name)}</b> - <a href="${esc(x.website)}" target="_blank" rel="noopener">website</a></div>`).join('')}</div><h2>Provider call log</h2><p><small>Outcome only. No keys, codes or PINs are recorded.</small></p>`
      + table(['Time', 'Kind', 'Operation', 'Reference', 'Outcome', 'HTTP', 'ms', 'Error'], log.map((l) => `<tr><td>${new Date(l.created_at).toLocaleString()}</td><td>${esc(l.provider_kind)}</td><td>${esc(l.op)}</td><td>${esc(l.reference || '')}</td><td>${badge(l.outcome === 'ok' ? 'completed' : 'rejected')} ${esc(l.outcome)}</td><td>${l.http_status || ''}</td><td>${l.duration_ms ?? ''}</td><td>${esc(l.error || '')}</td></tr>`));
  };
  V.gcproviders.bind = () => {
    const sel = q('#ps-new'); if (sel) sel.onchange = () => {
      const pr = (window.__gcpresets || []).find((x) => x.id === sel.value); const note = q('#ps-note');
      if (!pr) { note.style.display = 'none'; return; }
      note.style.display = ''; note.innerHTML = `<b>${esc(pr.name)}</b><p>${esc(pr.note)}</p>${pr.api_key_format ? `<p>API key format: <b>${esc(pr.api_key_format)}</b></p>` : ''}<p><a href="${esc(pr.website)}" target="_blank" rel="noopener">Provider website</a></p>`;
      const c = pr.config || {}; const set = (id, v) => { const el = q(`#${id}-new`); if (el && v !== undefined) el.value = v; };
      set('n', pr.name); set('at', c.auth_type || 'header'); set('pp', (c.paths || {}).purchase || ''); set('pq', (c.paths || {}).status || ''); set('bt', c.body_template || ''); set('xh', kvText(c.extra_headers));
      set('ss', (c.map || {}).status || ''); set('mc', (c.map || {}).codes || 'codes'); set('mr', (c.map || {}).ref || 'reference'); set('cf', (c.map || {}).code_field || 'code'); set('pf', (c.map || {}).pin_field || 'pin');
      set('sv1', (c.status || {}).success || ''); set('sv2', (c.status || {}).pending || ''); set('sv3', (c.status || {}).failed || ''); set('to', c.timeout_ms || 15000);
    };
    qa('form.gp').forEach((f) => { const k = f.dataset.id || 'new'; const g = (x) => q(`#${x}-${k}`);
      f.onsubmit = async (e) => { e.preventDefault();
        const config = { auth_type: g('at').value, auth_header: g('ah').value, auth_prefix: g('ap').value, query_param: g('qp').value, paths: { purchase: g('pp').value, ...(g('pt').value ? { test: g('pt').value } : {}), ...(g('pq').value ? { status: g('pq').value } : {}) },
          map: { codes: g('mc').value, ref: g('mr').value, success: g('ms').value, status: g('ss').value, code_field: g('cf').value, pin_field: g('pf').value }, status: { success: g('sv1').value, pending: g('sv2').value, failed: g('sv3').value },
          body_template: g('bt').value.trim(), extra_headers: kvParse(g('xh').value), oauth: { token_url: g('ot').value, token_path: g('op').value, token_field: g('of').value, extra: kvParse(g('ox').value) },
          timeout_ms: g('to').value, retries: g('rt').value, retry_safe: g('rs').checked };
        const body = { name: g('n').value, base_url: g('u').value, api_key: g('k').value || undefined, enabled: g('en').checked, config };
        try { await api(f.dataset.id ? '/gc-providers/' + f.dataset.id : '/gc-providers', { method: f.dataset.id ? 'PUT' : 'POST', body }); alert('Saved'); route(); } catch (x) { g('e').textContent = x.message; } }; });
    qa('.gtest').forEach((b) => b.onclick = async () => { b.disabled = true; try { const r = await api(`/gc-providers/${b.dataset.id}/test`, { method: 'POST' }); alert(`${r.ok ? 'OK' : 'Problem'}: ${r.message}${r.http_status ? ` (HTTP ${r.http_status}, ${r.ms} ms)` : ''}`); route(); } catch (x) { fail(x); } b.disabled = false; });
    qa('.gdel').forEach((b) => b.onclick = async () => { if (!confirm('Delete this provider? Gift cards using it switch to manual.')) return; try { await api('/gc-providers/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ---- connection test buttons on the existing single-provider page (payout, UPI name check, legacy gift card supplier) ----
  { const _pb = V.providers && V.providers.bind;
    if (_pb) V.providers.bind = function () {
      _pb.apply(this, arguments);
      qa('form.pv').forEach((f) => { const k = f.dataset.k; const row = f.querySelector('.row'); if (!row || row.querySelector('.ptest')) return;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sec ptest'; b.textContent = 'Test connection';
        b.onclick = async () => { b.disabled = true; try { const r = await api('/provider-test/' + k, { method: 'POST' }); alert(`${r.ok ? 'OK' : 'Problem'}: ${r.message}${r.http_status ? ` (HTTP ${r.http_status}, ${r.ms} ms)` : ''}`); } catch (x) { fail(x); } b.disabled = false; };
        row.appendChild(b); });
    };
  }

  // ---- release 1.5: admin dashboard ----
  const bars = (arr, cls, fmt) => { const m = Math.max(1, ...arr.map((x) => x.value)); return `<div class="bars ${cls || ''}">${arr.map((x) => `<i style="height:${Math.max(3, Math.round((x.value / m) * 100))}%" data-t="${esc(x.day.slice(5))}: ${fmt ? fmt(x.value) : x.value}"></i>`).join('')}</div><div class="axis"><span>${esc(arr[0].day.slice(5))}</span><span>${esc(arr[arr.length - 1].day.slice(5))}</span></div>`; };
  const kpi = (label, val, cls, href) => `<div class="kpi ${cls || ''}"><span>${label}</span><b>${val}</b>${href ? `<a href="#/${href}"></a>` : ''}</div>`;
  const COL = { pending: '#f59e0b', under_review: '#8b5cf6', approved: '#10b981', paid: '#3b82f6', rejected: '#ef4444' };
  V.dashboard = async () => {
    const d = await api('/dashboard2'); const k = d.kpi; const tot = d.byStatus.reduce((a, b) => a + b.n, 0);
    let acc = 0; const seg = d.byStatus.map((x) => { const st = acc; acc += (x.n / tot) * 100; return `${COL[x.status] || '#94a3b8'} ${st}% ${acc}%`; }).join(',');
    const alerts = [k.providerErrors24 ? `${k.providerErrors24} provider call(s) failed in the last 24 hours` : '', k.stuckGift ? `${k.stuckGift} gift card withdrawal(s) need a provider check` : ''].filter(Boolean);
    return `<div class="card row"><input id="gsq" placeholder="Search users, listing IDs, withdrawal Order IDs (3+ characters)" style="flex:1;min-width:200px"><button id="gsb">Search</button></div><div id="gsr"></div><div class="dh"><div><h1>Dashboard</h1><p>${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><div class="row"><a class="btn" href="#/listings-pending">Review listings</a><a class="btn sec" href="#/withdrawals">Withdrawals</a></div></div>
    ${alerts.length ? `<div class="card" style="border-left:4px solid #ef4444">${alerts.map((a) => `<div>${esc(a)}. <a href="#/${/gift/.test(a) ? 'giftwd' : 'gcproviders'}">Open</a></div>`).join('')}</div>` : ''}
    <div class="kpis">${kpi('Pending listings', k.pendingListings, k.pendingListings ? 'warn' : '', 'listings-pending')}${kpi('Pending payouts', k.pendingWithdrawals, k.pendingWithdrawals ? 'warn' : '', 'withdrawals')}${kpi('Gift card requests', k.pendingGift, k.pendingGift ? 'vio' : '', 'giftwd')}${kpi('Open tickets', k.openTickets, k.openTickets ? 'bad' : '', 'tickets-open')}${kpi('Users', `${k.users} <small>+${k.newUsers7} this week</small>`, 'info', 'users')}${kpi('Total listings', k.listings, 'info', 'listings')}${kpi('Listing earnings paid in', money(k.earnings), '', 'transactions')}${kpi('Paid out', money(k.paidOut), '', 'withdrawals')}${kpi('Wallet liability', money(k.liability), 'vio', 'wallets')}</div>
    <div class="dgrid three"><div class="dcard"><h3>New users, 14 days</h3>${bars(d.signups, 'b2')}</div><div class="dcard"><h3>Listings, 14 days</h3>${bars(d.listings, 'b3')}</div><div class="dcard"><h3>Earnings, 14 days</h3>${bars(d.paid, '', money)}</div></div>
    <div class="dgrid"><div class="dcard"><h3>Oldest listings waiting <a href="#/listings-pending">Open queue</a></h3>${d.oldestListings.length ? `<table class="mini"><tr><th>ID</th><th>Service</th><th>Price</th><th>Waiting since</th></tr>${d.oldestListings.map((x) => `<tr><td><span class="mono">${esc(x.listing_code)}</span></td><td>${esc(x.service_name)}</td><td>${money(x.price)}</td><td>${new Date(x.created_at).toLocaleString()}</td></tr>`).join('')}</table>` : '<p class="empty">Queue is empty.</p>'}</div>
    <div class="dcard"><h3>Listings by status</h3>${tot ? `<div class="donut" style="background:conic-gradient(${seg})" data-c="${tot}"></div><div class="legend">${d.byStatus.map((x) => `<span><i style="background:${COL[x.status] || '#94a3b8'}"></i>${esc(x.status.replace('_', ' '))}: <b>${x.n}</b></span>`).join('')}</div>` : '<p class="empty">No listings yet.</p>'}</div></div>
    <div class="dgrid"><div class="dcard"><h3>Oldest payouts waiting <a href="#/withdrawals">Open</a></h3>${d.oldestPayouts.length ? `<table class="mini"><tr><th>Order ID</th><th>Method</th><th>Amount</th><th>Status</th></tr>${d.oldestPayouts.map((x) => `<tr><td><span class="mono">${esc(x.code)}</span></td><td>${esc(x.method)}</td><td>${money(x.amount)}</td><td>${badge(x.status)}</td></tr>`).join('')}</table>` : '<p class="empty">No payouts waiting.</p>'}</div>
    <div class="dcard"><h3>Top sellers, 30 days</h3>${d.topSellers.length ? `<table class="mini">${d.topSellers.map((x) => `<tr><td>${esc(x.full_name)}<br><small>${esc(x.email)}</small></td><td>${x.listings}</td><td>${money(x.value)}</td></tr>`).join('')}</table>` : '<p class="empty">No data yet.</p>'}</div></div>
    ${d.recentErrors.length ? `<div class="dcard"><h3>Recent provider problems <a href="#/gcproviders">Provider log</a></h3><table class="mini"><tr><th>Provider</th><th>Operation</th><th>Outcome</th><th>HTTP</th><th>Message</th><th>Time</th></tr>${d.recentErrors.map((x) => `<tr><td>${esc(x.provider_kind)}</td><td>${esc(x.op)}</td><td>${esc(x.outcome)}</td><td>${x.http_status || ''}</td><td>${esc(x.error || '')}</td><td>${new Date(x.created_at).toLocaleString()}</td></tr>`).join('')}</table></div>` : ''}`;
  };
})();

(function () {
  const wire = () => { const b = document.getElementById('gsb'); if (!b || b.dataset.w) return; b.dataset.w = '1';
    const go = async () => { const r = await api('/search?q=' + encodeURIComponent(document.getElementById('gsq').value)).catch((e) => { alert(e.message); return []; });
      document.getElementById('gsr').innerHTML = r.length ? `<div class="card">${r.map((x) => `<div><b>${esc(x.type)}</b> <a href="#/${esc(x.link)}">${esc(x.label)}</a></div>`).join('')}</div>` : '<div class="card empty">No matches.</div>'; };
    b.onclick = go; document.getElementById('gsq').onkeydown = (e) => { if (e.key === 'Enter') go(); }; };
  const prev = V.dashboard; V.dashboard.bind = wire; void prev;
})();
