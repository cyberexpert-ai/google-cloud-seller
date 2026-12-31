'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const A = { csrf: null, admin: null };
async function api(path, o = {}) {
  const init = { method: o.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (A.csrf) init.headers['X-CSRF-Token'] = A.csrf;
  if (o.body instanceof FormData) init.body = o.body;
  else if (o.body) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(o.body); }
  const r = await fetch('/api/admin' + path, init);
  if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.error || 'Failed'); e.status = r.status; throw e; }
  return (r.headers.get('content-type') || '').includes('json') ? r.json() : r.text();
}
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const badge = (s) => `<span class="badge ${esc(s)}">${esc(String(s).replace('_', ' '))}</span>`;
const table = (head, rows) => `<div class="card table-wrap"><table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.join('') || `<tr><td colspan=${head.length}>Nothing here</td></tr>`}</table></div>`;
const ask = (m) => prompt(m);

const MENU = [
  ['OVERVIEW', [['dashboard', 'Dashboard'], ['analytics', 'Analytics'], ['reports-day', 'Daily Reports'], ['reports-month', 'Monthly Reports']]],
  ['USERS', [['users', 'All Users / Search'], ['users-active', 'Active Users'], ['users-suspended', 'Suspended Users'], ['users-banned', 'Banned Users']]],
  ['LISTINGS', [['listings', 'All Listings'], ['listings-pending', 'Pending'], ['listings-under_review', 'Under Review'], ['listings-approved', 'Approved'], ['listings-rejected', 'Rejected'], ['listings-paid', 'Paid'], ['bulk-submissions', 'Bulk Submissions'], ['duplicates', 'Duplicate Detection']]],
  ['FINANCE', [['wallets', 'Wallet Management'], ['transactions', 'Transactions'], ['withdrawals', 'Withdrawals'], ['payments', 'Payment History'], ['reconciliation', 'Reconciliation'], ['settings-payout', 'Payout Settings'], ['exports', 'Export CSV']]],
  ['REFERRALS', [['referrals', 'Management, Leaderboard & Reports'], ['settings-referral', 'Reward Configuration']]],
  ['SUPPORT', [['tickets', 'All Tickets'], ['tickets-open', 'Open'], ['tickets-waiting_user', 'Pending (waiting for user)'], ['tickets-mine', 'Assigned to me'], ['tickets-resolved', 'Resolved'], ['settings-support', 'Support Bot Settings']]],
  ['COMMUNICATION', [['monitor', 'Notifications'], ['broadcast', 'Broadcast / Announcements'], ['emaillogs', 'Email Notifications']]],
  ['CONTENT', [['content', 'Tutorials, Help & Examples'], ['surname', 'Surname Tutorial Video'], ['faqs', 'FAQ Management'], ['banners', 'Banner Management']]],
  ['SYSTEM', [['pricing', 'Pricing'], ['channels', 'Mandatory Channels'], ['settings-website', 'Website Settings'], ['settings-bot', 'Bot Settings'], ['settings-security', 'Security'], ['settings-maintenance', 'Maintenance Mode'], ['settings-registration', 'Registration Settings'], ['settings-submission', 'Submission Settings'], ['settings-storage', 'Storage Settings'], ['health', 'Backup Settings & System Health'], ['settings', 'All Settings'], ['admins', 'Admins & Roles'], ['audit', 'Audit Logs'], ['events', 'System Event Logs']]],
];

function shell(active, html) {
  return `<div class="app"><nav class="side" id="side"><div class="brand"><img src="/assets/logo.svg" width="26" alt="">ZOVO Seller Admin</div>${MENU.map(([g, it]) => `<div class="grp">${g}</div>${it.map(([k, l]) => `<a href="#/${k}" class="${k === active ? 'on' : ''}">${l}</a>`).join('')}`).join('')}</nav>
  <div class="main"><div class="top"><button class="burger" id="burger" aria-label="Menu">Menu</button><div class="top-title"><small>Super Admin</small><b id="toptitle">Dashboard</b></div><div class="top-actions"><span class="top-user"><i>${esc((A.admin.name || "A").trim().charAt(0).toUpperCase())}</i><span>${esc(A.admin.name)}<small>${esc(A.admin.role)}</small></span></span><button class="sec" id="out">Logout</button></div></div><div class="content" id="view">${html}</div></div></div>`;
}
const V = {};
V.dashboard = async () => {
  const s = await api('/stats'); const L = { total_users: 'Total users', active_users: 'Active users', total_listings: 'Total listings', pending_listings: 'Pending', approved_listings: 'Approved', rejected_listings: 'Rejected', paid_listings: 'Paid', total_earnings: 'Total earnings', total_withdrawals: 'Total withdrawals', pending_withdrawals: 'Pending withdrawals', referral_rewards: 'Referral rewards', open_tickets: 'Open tickets' };
  return `<h1>Dashboard</h1><div class="grid">${Object.entries(L).map(([k, l]) => `<div class="card stat"><b>${/earn|withdrawals$|rewards/.test(k) && k !== 'pending_withdrawals' ? money(s[k]) : s[k]}</b><span>${l}</span></div>`).join('')}</div>`;
};
V.reports = async (arg) => { const r = await api('/reports?unit=' + (arg === 'month' ? 'month' : 'day')); return `<h1>${arg === 'month' ? 'Monthly' : 'Daily'} report</h1>` + table(['Period', 'Listings', 'Paid amount'], r.map((x) => `<tr><td>${new Date(x.period).toLocaleDateString()}</td><td>${x.listings}</td><td>${money(x.paid)}</td></tr>`)); };
V.users = async (arg) => {
  const r = await api('/users' + (arg ? '?status=' + arg : ''));
  return `<h1>Users</h1><div class="card row"><input id="uq" placeholder="Search name/email" style="max-width:260px"><button id="usearch">Search</button></div><div id="ures">${userTable(r)}</div>`;
};
const userTable = (r) => table(['Name', 'Email', 'Status', 'Available', 'Hold', 'Actions'], r.map((u) => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td>${badge(u.status)}</td><td>${money(u.available)}</td><td>${money(u.hold)}</td><td class="row"><button class="sec act" data-a="view" data-id="${u.id}">View</button><button class="sec act" data-a="suspended" data-id="${u.id}">Suspend</button><button class="danger act" data-a="banned" data-id="${u.id}">Ban</button><button class="sec act" data-a="active" data-id="${u.id}">Unban</button><button class="sec act" data-a="credit" data-id="${u.id}">+Bal</button><button class="sec act" data-a="debit" data-id="${u.id}">-Bal</button><button class="sec act" data-a="timeline" data-id="${u.id}">Timeline</button><button class="sec act" data-a="note" data-id="${u.id}">Notes</button></td></tr>`));
V.users.bind = () => {
  const wire = () => document.querySelectorAll('.act').forEach((b) => b.onclick = async () => {
    const id = b.dataset.id; const a = b.dataset.a;
    try {
      if (a === 'view') { const d = await api('/users/' + id); alert(`${d.user.full_name} <${d.user.email}>\nAvailable ${d.wallet.available} · Hold ${d.wallet.hold} · Lifetime ${d.wallet.lifetime}\nListings:\n` + d.listings.map((l) => `${l.listing_code} ${l.status} ${l.price}`).join('\n') + '\nRecent logins:\n' + d.logins.map((l) => `${l.action} ${l.ip}`).join('\n')); }
      else if (a === 'credit' || a === 'debit') { const amount = ask('Amount'); const reason = amount && ask('Reason (required)'); if (amount && reason) { const r = await api(`/users/${id}/balance`, { method: 'POST', body: { amount, reason, direction: a } }); alert('Done ' + r.txn); } }
      else if (a === 'timeline') { const t = await api(`/users/${id}/timeline`); alert(t.map((x) => `${new Date(x.created_at).toLocaleString()} [${x.kind}] ${x.detail}`).join('\n') || 'No activity'); }
      else if (a === 'note') { const n = await api(`/users/${id}/notes`); const add = ask('Existing notes:\n' + (n.map((x) => `- ${x.note} (${x.admin || ''})`).join('\n') || '(none)') + '\n\nAdd a note (blank to cancel):'); if (add) await api(`/users/${id}/notes`, { method: 'POST', body: { note: add } }); }
      else { const reason = ask('Reason'); await api(`/users/${id}/status`, { method: 'POST', body: { status: a, reason } }); route(); }
    } catch (e) { alert(e.message); }
  });
  wire();
  $('#usearch').onclick = async () => { $('#ures').innerHTML = userTable(await api('/users?q=' + encodeURIComponent($('#uq').value))); wire(); };
};
V.listings = async (arg) => {
  const r = await api('/listings' + (arg ? '?status=' + arg : ''));
  return `<h1>Listings ${arg ? '· ' + arg.replace('_', ' ') : ''}</h1>` + table(['ID', 'User', 'Service', 'Seller details', 'Shot', 'Price', 'Status', 'Flags', 'Actions'], r.map((l) => `<tr><td>${esc(l.listing_code)}</td><td>${esc(l.email)}</td><td>${esc(l.service_name)}</td><td>${esc(l.contact_email || '')}<br>${esc(l.first_name || '')} ${esc(l.surname || '')}<br><small>${l.service_created_at ? esc(String(l.service_created_at).slice(0, 10)) : ''}</small></td><td>${l.screenshot ? `<a target="_blank" href="/api/admin/files/${esc(l.screenshot.split('/').pop())}">view</a>` : ''}</td><td>${money(l.price)}</td><td>${badge(l.status)}${l.rejection_reason ? `<br><small>${esc(l.rejection_reason)}</small>` : ''}</td><td>${Number(l.duplicates) ? '<span class="err">duplicate?</span>' : ''}</td><td class="row">${['under_review', 'approved', 'rejected', 'paid'].map((s) => `<button class="sec ls" data-id="${l.id}" data-s="${s}">${s.replace('_', ' ')}</button>`).join('')}</td></tr>`));
};
V.listings.bind = () => document.querySelectorAll('.ls').forEach((b) => b.onclick = async () => {
  try {
    const body = { status: b.dataset.s };
    if (b.dataset.s === 'rejected') { body.reason = ask('Rejection reason (shown to user)'); if (!body.reason) return; }
    if (b.dataset.s === 'approved' || b.dataset.s === 'paid') { const a = ask('Payment amount (blank = quoted price)'); if (a) body.amount = a; }
    await api(`/listings/${b.dataset.id}/status`, { method: 'POST', body }); route();
  } catch (e) { alert(e.message); }
});
V.withdrawals = async () => {
  const r = await api('/withdrawals');
  return '<h1>Withdrawals</h1>' + table(['ID', 'User', 'Amount', 'To', 'Status', 'Ref/Reason', 'Actions'], r.map((w) => `<tr><td>${esc(w.withdrawal_code)}</td><td>${esc(w.email)}</td><td>${money(w.amount)}</td><td>${esc(w.masked)} <button class="sec rv" data-id="${w.bank_account_id}">Reveal</button></td><td>${badge(w.status)}</td><td>${esc(w.payment_reference || w.rejection_reason || '')}</td><td class="row">${['processing', 'approve', 'reject', 'paid'].map((a) => `<button class="sec wd" data-id="${w.id}" data-a="${a}">${a}</button>`).join('')}</td></tr>`));
};
V.withdrawals.bind = () => {
  document.querySelectorAll('.rv').forEach((b) => b.onclick = async () => { try { const d = await api('/bank-accounts/' + b.dataset.id + '/reveal'); alert(Object.entries(d).map(([k, v]) => `${k}: ${v}`).join('\n')); } catch (e) { alert(e.message); } });
  document.querySelectorAll('.wd').forEach((b) => b.onclick = async () => {
    const body = {}; if (b.dataset.a === 'reject') { body.reason = ask('Rejection reason'); if (!body.reason) return; } if (b.dataset.a === 'paid') { body.reference = ask('Verified payment reference'); if (!body.reference) return; }
    try { await api(`/withdrawals/${b.dataset.id}/${b.dataset.a}`, { method: 'POST', body }); route(); } catch (e) { alert(e.message); }
  });
};
V.transactions = async () => { const r = await api('/transactions'); return '<h1>Transactions</h1>' + table(['ID', 'User', 'Type', 'Amount', 'Listing', 'Ref', 'Date'], r.map((t) => `<tr><td>${esc(t.txn_code)}</td><td>${esc(t.email)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td><td>${esc(t.listing_code || '')}</td><td>${esc(t.reference || '')}</td><td>${new Date(t.created_at).toLocaleDateString()}</td></tr>`)); };
V.exports = async () => '<h1>Export CSV</h1><div class="card row"><a class="btn" href="/api/admin/export/payments">Payments</a><a class="btn" href="/api/admin/export/listings">Listings</a><a class="btn" href="/api/admin/export/withdrawals">Withdrawals</a></div>';
V.tickets = async (arg) => {
  const qs = arg === 'mine' ? '?assigned=1' : arg ? '?status=' + arg : '';
  const r = await api('/tickets' + qs);
  return `<h1>Tickets</h1><div class="card row"><input id="tq" placeholder="Search ticket, email, listing ID" style="max-width:300px"><button id="ts">Search</button></div><div id="tres">${ticketTable(r)}</div>`;
};
const ticketTable = (r) => table(['ID', 'User', 'Subject', 'Priority', 'Status', 'Unread'], r.map((t) => `<tr><td><a href="#/ticket/${t.id}">${esc(t.ticket_code)}</a></td><td>${esc(t.email)}</td><td>${esc(t.subject)}</td><td>${esc(t.priority)}</td><td>${badge(t.status)}</td><td>${Number(t.unread) || ''}</td></tr>`));
V.tickets.bind = () => { $('#ts').onclick = async () => { $('#tres').innerHTML = ticketTable(await api('/tickets?q=' + encodeURIComponent($('#tq').value))); }; };
V.ticket = async (id) => {
  const t = await api('/tickets/' + id);
  return `<h1>${esc(t.ticket_code)} · ${esc(t.subject)}</h1><p>${esc(t.full_name)} &lt;${esc(t.email)}&gt; · ${badge(t.status)} · priority ${esc(t.priority)}</p><div class="card">${t.messages.map((m) => `<div class="msg ${m.sender}" ${m.internal ? 'style="background:#fef9c3;color:#713f12"' : ''}><b>${m.internal ? 'Internal note' : m.sender}</b> <small>${new Date(m.created_at).toLocaleString()} · ${esc(m.source)}</small><br>${esc(m.body)}</div>`).join('')}</div>
  <div class="card"><textarea id="body" rows="3"></textarea><div class="row"><button id="reply">Reply</button><button class="sec" id="note">Add internal note</button><button class="sec" id="assign">Assign to me</button>${['in_progress', 'waiting_user', 'resolved', 'closed', 'open'].map((s) => `<button class="sec st" data-s="${s}">${s === 'open' ? 'Reopen' : s.replace('_', ' ')}</button>`).join('')}<select id="prio">${['low', 'normal', 'high', 'urgent'].map((p) => `<option ${p === t.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></div></div>`;
};
V.ticket.bind = (id) => {
  const send = (internal) => async () => { try { await api(`/tickets/${id}/reply`, { method: 'POST', body: { body: $('#body').value, internal } }); route(); } catch (e) { alert(e.message); } };
  $('#reply').onclick = send(false); $('#note').onclick = send(true);
  $('#assign').onclick = async () => { await api(`/tickets/${id}/assign`, { method: 'POST', body: {} }); route(); };
  $('#prio').onchange = async () => { await api(`/tickets/${id}/priority`, { method: 'POST', body: { priority: $('#prio').value } }); };
  document.querySelectorAll('.st').forEach((b) => b.onclick = async () => { await api(`/tickets/${id}/status`, { method: 'POST', body: { status: b.dataset.s } }); route(); });
};
V.broadcast = async () => '<h1>Broadcast announcement</h1><form id="f" class="card"><label>Title</label><input id="title" required><label>Message</label><textarea id="body" rows="4" required></textarea><div id="err" class="err"></div><button>Send to all active users</button></form>';
V.broadcast.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); if (!confirm('Send to ALL active users?')) return; try { const r = await api('/broadcast', { method: 'POST', body: { title: $('#title').value, body: $('#body').value } }); $('#err').className = 'ok'; $('#err').textContent = `Queued for ${r.queued} users (delivery results appear in System Health).`; } catch (x) { $('#err').textContent = x.message; } }; };
V.content = async () => {
  const c = await api('/content');
  return `<h1>Content (tutorials, help articles, example screenshots)</h1><form id="f" class="card"><label>Kind</label><select id="kind"><option value="tutorial">Tutorial</option><option value="help">Help Center article</option><option value="example">Example screenshot / instruction (image)</option></select><label>Category</label><select id="cat"><option value="">None</option>${c.categories.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><label>Title</label><input id="title" required><label>Text / instructions</label><textarea id="body" rows="3"></textarea><label>Upload image or video (MP4/WebM)</label><input id="file" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"><label>Optional thumbnail (image)</label><input id="thumb" type="file" accept="image/png,image/jpeg,image/webp"><label>Or external link (https)</label><input id="media"><label>Link type</label><select id="mt"><option value="">none</option><option>image</option><option>video</option><option>link</option></select><div id="err" class="err"></div><button>Publish</button></form>` + table(['Kind', 'Title', 'Media', 'Published', ''], c.items.filter((i) => i.kind !== 'surname_video').map((i) => `<tr><td>${esc(i.kind)}</td><td>${esc(i.title)}</td><td>${i.media_path ? `<a target="_blank" href="/media/${esc(i.media_path)}">preview</a>` : esc(i.media_url || '')}</td><td>${i.published}</td><td class="row">${i.media_path || i.media_url ? `<button class="sec cm" data-id="${i.id}">Remove media</button>` : ''}<button class="danger cd" data-id="${i.id}">Delete</button></td></tr>`));
};
V.content.bind = () => {
  $('#f').onsubmit = async (e) => { e.preventDefault(); try { const fd = new FormData(); fd.append('kind', $('#kind').value); fd.append('category_id', $('#cat').value); fd.append('title', $('#title').value); fd.append('body', $('#body').value); fd.append('media_url', $('#media').value); fd.append('media_type', $('#mt').value); if ($('#file').files[0]) fd.append('file', $('#file').files[0]); if ($('#thumb').files[0]) fd.append('thumbnail', $('#thumb').files[0]); await api('/content/upload', { method: 'POST', body: fd }); route(); } catch (x) { $('#err').textContent = x.message; } };
  document.querySelectorAll('.cd').forEach((b) => b.onclick = async () => { if (confirm('Delete?')) { await api('/content/' + b.dataset.id, { method: 'DELETE' }); route(); } });
  document.querySelectorAll('.cm').forEach((b) => b.onclick = async () => { await api(`/content/${b.dataset.id}/clear-media`, { method: 'POST', body: { what: 'media' } }); route(); });
};
V.surname = async () => {
  const c = await api('/content'); const t = c.items.find((i) => i.kind === 'surname_video');
  const has = t && (t.media_path || t.media_url);
  return `<h1>Surname Tutorial Video</h1><p>Shown to sellers beside the Surname field (website and Seller Bot). Upload your own video; nothing is hardcoded.</p>
  ${has ? `<div class="card"><h2>Current video</h2>${t.media_path ? `<video controls playsinline style="max-width:100%" src="/media/${esc(t.media_path)}" ${t.thumbnail_path ? `poster="/media/${esc(t.thumbnail_path)}"` : ''}></video>` : `<a target="_blank" rel="noopener" href="${esc(t.media_url)}">${esc(t.media_url)}</a>`}<p>${esc(t.title)} — ${esc(t.body || '')}</p><div class="row"><button class="danger" id="delvid">Delete video</button>${t.thumbnail_path ? '<button class="sec" id="delthumb">Remove thumbnail</button>' : ''}</div></div>` : '<div class="card">No video uploaded yet. Sellers will see “not available yet”.</div>'}
  <form id="f" class="card"><h2>${has ? 'Replace / update' : 'Upload'} video</h2><label>Title</label><input id="title" required value="${esc(t ? t.title : 'How to Find Your Surname?')}"><label>Written explanation (optional)</label><textarea id="body" rows="3">${esc(t ? t.body || '' : '')}</textarea><label>Video file (MP4 or WebM)</label><input id="file" type="file" accept="video/mp4,video/webm"><label>Thumbnail (optional image)</label><input id="thumb" type="file" accept="image/png,image/jpeg,image/webp"><label>Or video link (https)</label><input id="media"><div id="err" class="err"></div><button>Save</button></form>`;
};
V.surname.bind = async () => {
  const c = await api('/content'); const t = c.items.find((i) => i.kind === 'surname_video');
  $('#f').onsubmit = async (e) => { e.preventDefault(); try { const fd = new FormData(); fd.append('kind', 'surname_video'); fd.append('title', $('#title').value); fd.append('body', $('#body').value); fd.append('media_url', $('#media').value); if (t) fd.append('id', t.id); if ($('#file').files[0]) fd.append('file', $('#file').files[0]); if ($('#thumb').files[0]) fd.append('thumbnail', $('#thumb').files[0]); $('#err').className = 'ok'; $('#err').textContent = 'Uploading…'; await api('/content/upload', { method: 'POST', body: fd }); route(); } catch (x) { $('#err').className = 'err'; $('#err').textContent = x.message; } };
  const d = $('#delvid'); if (d) d.onclick = async () => { if (confirm('Delete the surname tutorial video?')) { await api('/content/' + t.id, { method: 'DELETE' }); route(); } };
  const dt = $('#delthumb'); if (dt) dt.onclick = async () => { await api(`/content/${t.id}/clear-media`, { method: 'POST', body: { what: 'thumbnail' } }); route(); };
};
V.pricing = async () => {
  const r = await api('/pricing');
  return '<h1>Pricing, promotions & eligibility</h1>' + table(['Code', 'Name', 'Base', 'Promo', 'Age min/max', 'Bonus', 'Active window', 'Active', ''], r.map((p) => `<tr><td>${esc(p.category_code)}</td><td>${esc(p.category_name)}</td><td>${money(p.base_price)}</td><td>${p.promo_price != null ? `${money(p.promo_price)}<br><small>${esc((p.promo_starts_at || '').slice(0, 10))} → ${esc((p.promo_ends_at || '').slice(0, 10))}</small>` : '-'}</td><td>${p.min_age_days} / ${p.max_age_days ?? '-'}</td><td>${money(p.age_bonus)}</td><td><small>${esc((p.active_from || '').slice(0, 10))} → ${esc((p.active_until || '').slice(0, 10))}</small></td><td>${p.active}</td><td><button class="sec pe" data-p='${esc(JSON.stringify(p))}'>Edit</button></td></tr>`)) + '<button id="padd">Add category rule</button><p><small>Dates use YYYY-MM-DD. Leave blank for none.</small></p>';
};
V.pricing.bind = () => {
  const edit = async (p) => {
    const f = (k, m) => { const cur = p[k] == null ? '' : String(p[k]).slice(0, k.includes('_at') || k.includes('active_') ? 10 : 99); const v = ask(`${m} [${cur}]`); if (v === null) throw new Error('cancelled'); return v === '' ? (p[k] ?? null) : (v === '-' ? null : v); };
    try {
      const body = { ...p };
      if (!p.id) body.category_code = f('category_code', 'Category code');
      body.category_name = f('category_name', 'Name'); body.base_price = f('base_price', 'Base price'); body.min_age_days = f('min_age_days', 'Min age days'); body.max_age_days = f('max_age_days', 'Max age days (- = none)'); body.age_bonus = f('age_bonus', 'Age bonus');
      body.promo_price = f('promo_price', 'Promo price (- = none)'); body.promo_starts_at = f('promo_starts_at', 'Promo start (YYYY-MM-DD)'); body.promo_ends_at = f('promo_ends_at', 'Promo end (YYYY-MM-DD)');
      body.active_from = f('active_from', 'Active from (YYYY-MM-DD)'); body.active_until = f('active_until', 'Active until (YYYY-MM-DD)'); body.eligibility_notes = f('eligibility_notes', 'Eligibility notes');
      if (p.id) body.active = confirm('Keep rule active?');
      await api('/pricing', { method: 'POST', body }); route();
    } catch (e) { if (e.message !== 'cancelled') alert(e.message); }
  };
  document.querySelectorAll('.pe').forEach((b) => b.onclick = () => edit(JSON.parse(b.dataset.p)));
  $('#padd').onclick = () => edit({});
};
V.channels = async () => { const r = await api('/channels'); return '<h1>Mandatory channels</h1>' + table(['Title', 'Chat ID', 'URL', 'Enabled', ''], r.map((c) => `<tr><td>${esc(c.title)}</td><td>${esc(c.chat_id)}</td><td>${esc(c.url)}</td><td>${c.enabled}</td><td class="row"><button class="sec ct" data-id="${c.id}" data-p='${esc(JSON.stringify(c))}'>Toggle</button><button class="danger cx" data-id="${c.id}">Remove</button></td></tr>`)) + '<form id="f" class="card"><h2>Add channel</h2><input id="t" placeholder="Title"><input id="c" placeholder="@channelusername or -100…"><input id="u" placeholder="https://t.me/…"><button>Add</button></form><p>The seller bot must be an administrator of each channel to verify membership.</p>'; };
V.channels.bind = () => {
  $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/channels', { method: 'POST', body: { title: $('#t').value, chat_id: $('#c').value, url: $('#u').value } }); route(); } catch (x) { alert(x.message); } };
  document.querySelectorAll('.ct').forEach((b) => b.onclick = async () => { const c = JSON.parse(b.dataset.p); await api('/channels', { method: 'POST', body: { ...c, enabled: !c.enabled } }); route(); });
  document.querySelectorAll('.cx').forEach((b) => b.onclick = async () => { if (confirm('Remove?')) { await api('/channels/' + b.dataset.id, { method: 'DELETE' }); route(); } });
};
const GROUPS = {
  payout: ['min_withdrawal', 'max_withdrawal', 'withdrawal_fee', 'withdrawal_processing_time', 'supported_payment_methods'],
  referral: ['referral_enabled', 'referral_reward', 'referral_min_listings', 'referral_max_rewards_per_user', 'referral_campaign_start', 'referral_campaign_end', 'referral_eligibility_days'],
  support: ['support_welcome_message'], website: ['site_name'], bot: ['bot_welcome_message', 'membership_required'],
  security: ['session_days'], maintenance: ['maintenance_mode'], registration: ['registration_open'],
  submission: ['submissions_open', 'max_screenshot_mb', 'example_instructions'], storage: ['max_video_mb'],
};
V.settings = async (arg) => {
  const s = await api('/settings'); const keys = GROUPS[arg] || Object.keys(s);
  const all = [...new Set([...keys, ...(arg === 'referral' ? ['referral_campaign_start', 'referral_campaign_end', 'referral_eligibility_days'] : [])])];
  return `<h1>${arg ? esc(arg[0].toUpperCase() + arg.slice(1)) + ' settings' : 'All settings'}</h1><p>Only the Super Admin can save changes. Values are JSON (e.g. true, 100, "text", ["bank","upi"]).</p><form id="f" class="card">${all.map((k) => `<label>${esc(k)}</label><input data-k="${esc(k)}" value='${esc(JSON.stringify(s[k] ?? null))}'>`).join('')}<div id="err" class="err"></div><button>Save</button></form>`;
};
V.settings.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); const body = {}; document.querySelectorAll('[data-k]').forEach((i) => { try { body[i.dataset.k] = JSON.parse(i.value); } catch { body[i.dataset.k] = i.value; } }); try { await api('/settings', { method: 'PUT', body }); $('#err').className = 'ok'; $('#err').textContent = 'Saved'; } catch (x) { $('#err').className = 'err'; $('#err').textContent = x.message; } }; };
V.admins = async () => { const r = await api('/admins'); return '<h1>Admins & roles</h1>' + table(['Name', 'Email', 'Role', 'Active'], r.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.email)}</td><td>${esc(a.role)}</td><td>${a.active}</td></tr>`)) + '<form id="f" class="card"><h2>Add admin</h2><input id="n" placeholder="Name"><input id="e" placeholder="Email"><input id="p" type="password" placeholder="Password (12+ chars)"><select id="r"><option>finance_admin</option><option>listing_moderator</option><option>support_agent</option><option>readonly_admin</option><option>super_admin</option></select><button>Create</button></form>'; };
V.admins.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/admins', { method: 'POST', body: { name: $('#n').value, email: $('#e').value, password: $('#p').value, role: $('#r').value } }); route(); } catch (x) { alert(x.message); } }; };
V.audit = async () => { const r = await api('/audit-logs'); return '<h1>Audit logs</h1>' + table(['When', 'Admin', 'Action', 'Target', 'Details', 'IP'], r.map((l) => `<tr><td>${new Date(l.created_at).toLocaleString()}</td><td>${esc(l.admin_email || '')}</td><td>${esc(l.action)}</td><td>${esc(l.target_type || '')} ${esc(l.target_id || '')}</td><td><small>${esc(JSON.stringify(l.details || {}))}</small></td><td>${esc(l.ip || '')}</td></tr>`)); };
V.health = async () => { const h = await api('/health'); return `<h1>System health</h1><div class="grid">${['failed_notifications', 'failed_jobs', 'queued_jobs', 'failed_emails'].map((k) => `<div class="card stat"><b>${h[k]}</b><span>${k.replace('_', ' ')}</span></div>`).join('')}</div><div class="card"><p>Database: ${esc(h.db)}</p><p>${esc(h.backup)}</p><h2>Suspicious activity (≥5 failed logins in 1h)</h2>${h.suspicious_logins.map((x) => `<div>user ${esc(x.user_id)}: ${x.n}</div>`).join('') || 'None'}<button id="retry">Retry failed jobs</button></div>`; };
V.health.bind = () => { $('#retry').onclick = async () => { const r = await api('/jobs/retry', { method: 'POST' }); alert(`Retried ${r.retried}`); route(); }; };


V.analytics = async () => {
  const a = await api('/analytics');
  const list = (title, rows, f) => `<div class="card"><h2>${title}</h2>${rows.map(f).join('') || 'No data'}</div>`;
  return '<h1>Analytics (last 30 days)</h1>' +
    list('Listings by day', a.listings_by_day, (r) => `<div>${String(r.d).slice(0, 10)}: ${r.n} submitted, ${r.paid} paid</div>`) +
    list('New users by day', a.users_by_day, (r) => `<div>${String(r.d).slice(0, 10)}: ${r.n}</div>`) +
    list('By category', a.by_category, (r) => `<div>${esc(r.category_code)}: ${r.n} listings, paid ${money(r.paid)}</div>`) +
    list('By status', a.by_status, (r) => `<div>${badge(r.status)} ${r.n}</div>`) +
    list('Withdrawals', a.withdrawals_by_status, (r) => `<div>${badge(r.status)} ${r.n} · ${money(r.total)}</div>`) +
    list('Submission source', a.sources, (r) => `<div>${esc(r.source)}: ${r.n}</div>`);
};
V.wallets = async () => { const r = await api('/wallets'); return '<h1>Wallet management</h1>' + table(['User', 'Available', 'Hold', 'Withdrawn', 'Lifetime'], r.map((w) => `<tr><td>${esc(w.email)}</td><td>${money(w.available)}</td><td>${money(w.hold)}</td><td>${money(w.withdrawn)}</td><td>${money(w.lifetime_earnings)}</td></tr>`)) + '<p>Add/deduct balance from <a href="#/users">Users</a> (reason required, audited).</p>'; };
V.payments = async () => { const r = await api('/payments'); return '<h1>Payment history</h1>' + table(['ID', 'User', 'Type', 'Amount', 'Listing', 'Reference', 'Date'], r.map((t) => `<tr><td>${esc(t.txn_code)}</td><td>${esc(t.email)}</td><td>${esc(t.type)}</td><td>${money(t.amount)}</td><td>${esc(t.listing_code || '')}</td><td>${esc(t.reference || '')}</td><td>${new Date(t.created_at).toLocaleDateString()}</td></tr>`)); };
V.reconciliation = async () => { const r = await api('/reconciliation'); return `<h1>Financial reconciliation</h1><div class="card">Wallets checked: <b>${r.wallets_checked}</b> · Mismatches: <b class="${r.mismatches.length ? 'err' : 'ok'}">${r.mismatches.length}</b><p><small>Every wallet is recomputed from its transaction ledger and compared to the stored balances.</small></p></div>` + (r.mismatches.length ? table(['User', 'Available (stored/expected)', 'Hold', 'Withdrawn', 'Lifetime'], r.mismatches.map((m) => `<tr><td>${esc(m.email)}</td><td>${m.available} / ${m.expected_available}</td><td>${m.hold} / ${m.expected_hold}</td><td>${m.withdrawn} / ${m.expected_withdrawn}</td><td>${m.lifetime_earnings} / ${m.expected_lifetime}</td></tr>`)) : ''); };
V.referrals = async () => { const r = await api('/referrals'); return `<h1>Referral management & reports</h1><div class="grid"><div class="card stat"><b>${r.totals.total}</b><span>Referrals</span></div><div class="card stat"><b>${r.totals.qualified}</b><span>Qualified</span></div><div class="card stat"><b>${money(r.totals.rewards)}</b><span>Rewards paid</span></div></div><h2>Leaderboard</h2>` + table(['Name', 'Qualified', 'Total'], r.leaderboard.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.qualified}</td><td>${x.total}</td></tr>`)) + '<h2>All referrals</h2>' + table(['Referrer', 'Referred', 'Joined', 'Qualified', 'Reward'], r.rows.map((x) => `<tr><td>${esc(x.referrer)}</td><td>${esc(x.referred)}</td><td>${new Date(x.created_at).toLocaleDateString()}</td><td>${x.qualified ? 'Yes' : 'No'}</td><td>${x.reward ? money(x.reward) : '-'}</td></tr>`)); };
V.bulk = async () => { const r = await api('/bulk-submissions'); return '<h1>Bulk submissions</h1>' + table(['Batch', 'User', 'Listings', 'Approved/paid', 'Created'], r.map((b) => `<tr><td><small>${esc(b.bulk_batch_id)}</small></td><td>${esc(b.email)}</td><td>${b.listings}</td><td>${b.done}</td><td>${new Date(b.created_at).toLocaleString()}</td></tr>`)); };
V.duplicates = async () => { const r = await api('/duplicates'); return '<h1>Duplicate detection</h1>' + table(['Email', 'Category', 'Count', 'Listings'], r.map((d) => `<tr><td>${esc(d.email)}</td><td>${esc(d.category_code)}</td><td>${d.n}</td><td>${esc((d.listings || []).join(', '))}</td></tr>`)); };
V.monitor = async () => { const r = await api('/notifications-monitor'); return '<h1>Notifications</h1><h2>Failed Telegram deliveries</h2>' + table(['User', 'Title', 'Error', 'When', ''], r.failed.map((n) => `<tr><td>${esc(n.email)}</td><td>${esc(n.title)}</td><td>${esc(n.telegram_error)}</td><td>${new Date(n.created_at).toLocaleString()}</td><td><button class="sec nr" data-id="${n.id}">Retry</button></td></tr>`)) + '<h2>Recent</h2>' + table(['User', 'Type', 'Title', 'Telegram sent', 'When'], r.recent.map((n) => `<tr><td>${esc(n.email)}</td><td>${esc(n.type)}</td><td>${esc(n.title)}</td><td>${n.telegram_sent}</td><td>${new Date(n.created_at).toLocaleString()}</td></tr>`)); };
V.monitor.bind = () => document.querySelectorAll('.nr').forEach((b) => b.onclick = async () => { try { await api(`/notifications/${b.dataset.id}/retry`, { method: 'POST' }); alert('Retry queued'); } catch (e) { alert(e.message); } });
V.emaillogs = async () => { const r = await api('/email-logs'); return '<h1>Email notifications</h1>' + table(['To', 'Subject', 'Status', 'Error', 'When'], r.map((e) => `<tr><td>${esc(e.to_email)}</td><td>${esc(e.subject)}</td><td>${badge(e.status)}</td><td>${esc(e.error || '')}</td><td>${new Date(e.created_at).toLocaleString()}</td></tr>`)); };
V.events = async () => { const r = await api('/events'); return '<h1>System event logs</h1>' + table(['When', 'Source', 'Detail'], r.map((e) => `<tr><td>${new Date(e.created_at).toLocaleString()}</td><td>${esc(e.source)}</td><td>${esc(e.detail)}</td></tr>`)); };
V.faqs = async () => { const r = await api('/faqs'); return '<h1>FAQ management</h1><form id="f" class="card"><label>Question</label><input id="q" required><label>Answer</label><textarea id="a" rows="3" required></textarea><label>Sort order</label><input id="o" type="number" value="0"><div id="err" class="err"></div><button>Add FAQ</button></form>' + table(['Order', 'Question', ''], r.map((q) => `<tr><td>${q.sort_order}</td><td>${esc(q.question)}</td><td><button class="danger fd" data-id="${q.id}">Delete</button></td></tr>`)); };
V.faqs.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/faqs', { method: 'POST', body: { question: $('#q').value, answer: $('#a').value, sort_order: Number($('#o').value) } }); route(); } catch (x) { $('#err').textContent = x.message; } }; document.querySelectorAll('.fd').forEach((b) => b.onclick = async () => { await api('/faqs/' + b.dataset.id, { method: 'DELETE' }); route(); }); };
V.banners = async () => { const r = await api('/banners'); return '<h1>Banner management</h1><form id="f" class="card"><label>Title</label><input id="t" required><label>Text</label><input id="b"><label>Link (https, optional)</label><input id="l"><label>Starts (YYYY-MM-DD, optional)</label><input id="s"><label>Ends (YYYY-MM-DD, optional)</label><input id="e"><div id="err" class="err"></div><button>Add banner</button></form>' + table(['Title', 'Active', 'Window', ''], r.map((x) => `<tr><td>${esc(x.title)}</td><td>${x.active}</td><td>${esc((x.starts_at || '').slice(0, 10))} → ${esc((x.ends_at || '').slice(0, 10))}</td><td class="row"><button class="sec bt" data-p='${esc(JSON.stringify(x))}'>Toggle</button><button class="danger bd" data-id="${x.id}">Delete</button></td></tr>`)); };
V.banners.bind = () => { $('#f').onsubmit = async (e) => { e.preventDefault(); try { await api('/banners', { method: 'POST', body: { title: $('#t').value, body: $('#b').value, link_url: $('#l').value, starts_at: $('#s').value, ends_at: $('#e').value } }); route(); } catch (x) { $('#err').textContent = x.message; } }; document.querySelectorAll('.bt').forEach((b) => b.onclick = async () => { const x = JSON.parse(b.dataset.p); await api('/banners', { method: 'POST', body: { ...x, active: !x.active } }); route(); }); document.querySelectorAll('.bd').forEach((b) => b.onclick = async () => { await api('/banners/' + b.dataset.id, { method: 'DELETE' }); route(); }); };

// Menu button and Logout must work on the error screen too (2.3).
function bindShell() {
  const bg = $('#burger'); if (bg) bg.onclick = () => $('#side').classList.toggle('open');
  const out = $('#out'); if (out) out.onclick = async () => { await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': A.csrf } }); A.admin = null; A.csrf = null; route(); };
}
async function route() {
  const root = $('#root');
  if (!A.admin) { root.innerHTML = loginHtml(); $('#f').onsubmit = login; return; }
  const [p, ...rest] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
  let [page, arg] = p.split('-'); let key = page;
  if (p.startsWith('reports')) { key = 'reports'; arg = p.split('-')[1]; }
  if (p === 'ticket') { arg = rest.join('/'); }
  const fn = V[key] || V.dashboard;
  try {
    const html = await fn(arg);
    root.innerHTML = shell(p, html);
    bindShell();
    if (fn.bind) fn.bind(arg);
  } catch (e) { if (e.status === 401) { A.admin = null; route(); return; } root.innerHTML = shell(p, `<div class="card err">${esc(e.message)}</div>`); bindShell(); }
}
const loginHtml = () => '<div class="auth"><div class="card"><div class="brand"><img src="/assets/logo.svg" width="26" alt="">ZOVO Seller Admin</div><h1>Admin login</h1><form id="f"><label>Email</label><input id="email" type="email" required><label>Password</label><input id="password" type="password" required><div id="err" class="err"></div><button>Login</button></form></div></div>';
async function login(e) {
  e.preventDefault();
  try { const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: $('#email').value, password: $('#password').value }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); A.csrf = j.csrf; await init(); } catch (x) { $('#err').textContent = x.message; }
}
async function init() {
  try { const me = await api('/me'); A.admin = me.admin; A.csrf = me.csrf; } catch { A.admin = null; }
  if (A.admin && window.io) { const s = io(); s.on('ticket:new', () => { if (/tickets/.test(location.hash)) route(); }); s.on('listing:new', () => { if (/listings|dashboard/.test(location.hash)) route(); }); }
  route();
}
window.addEventListener('hashchange', route);
init();
