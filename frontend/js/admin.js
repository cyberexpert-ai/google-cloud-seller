/* Admin dashboard. Every request is re-authorised on the server; hiding this page is not security. */
const A = (p, o) => api('/admin' + p, o);
const SECTIONS = ['Dashboard', 'Listings', 'Withdrawals', 'Users', 'Pricing', 'Referrals', 'Channels', 'Broadcast', 'Support', 'Settings', 'Tutorials', 'Reports'];
const S = {};

P.admin = { auth: true, admin: true, run: async (root) => {
  root.innerHTML = `<h1>Admin</h1><div class="tabs" id="tabs">${SECTIONS.map((s, i) => `<button class="btn sm ${i ? '' : 'on'}" data-s="${s}">${s}</button>`).join('')}</div><div id="sec"></div>`;
  const go = async (name) => { $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.s === name)); const el = $('#sec'); el.innerHTML = '<p class="muted">Loading...</p>'; try { await S[name](el); } catch (e) { el.innerHTML = `<div class="card err">${H(e.message)}</div>`; } };
  $$('#tabs button').forEach((b) => (b.onclick = () => go(b.dataset.s)));
  go('Dashboard');
} };

S.Dashboard = async (el) => {
  const s = await A('/stats');
  const items = [['Total users', s.total_users], ['Active users (7d)', s.active_users_7d], ['Total listings', s.total_listings], ['Pending listings', s.pending_listings], ['Approved listings', s.approved_listings], ['Rejected listings', s.rejected_listings], ['Total earnings', money(s.total_earnings)], ['Total withdrawn', money(s.total_withdrawn)], ['Pending withdrawals', `${s.pending_withdrawals} (${money(s.pending_withdrawal_amount)})`], ['Referral rewards paid', money(s.referral_rewards_paid)], ['Referral rewards pending', money(s.referral_rewards_pending)], ['New users today', s.new_users_today], ['Listings today', s.listings_today]];
  el.innerHTML = `<div class="grid">${items.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>`;
};

S.Listings = async (el) => {
  const st = { status: 'pending_review', q: '', page: 1 };
  el.innerHTML = `<div class="row"><select id="fs" style="width:auto">${[['', 'All'], ['pending_review', 'Pending Review'], ['under_review', 'Under Review'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['paid', 'Paid']].map(([v, t]) => `<option value="${v}" ${v === st.status ? 'selected' : ''}>${t}</option>`).join('')}</select><input id="q" class="grow" placeholder="Search ID or name"><a class="btn sm" href="/api/admin/export/listings.csv">Export CSV</a></div><div class="card tablewrap" id="lt" style="margin-top:12px"></div><div id="pg"></div>`;
  const load = guard(async () => {
    const d = await A(`/listings?status=${st.status}&q=${encodeURIComponent(st.q)}&page=${st.page}&pageSize=15`);
    $('#lt').innerHTML = d.items.length ? `<table><tr><th>ID</th><th>User</th><th>Project</th><th>Status</th><th>Quote</th><th>Date</th><th></th></tr>${d.items.map((l) => `<tr><td>${H(l.code)}</td><td>${l.telegram_id}</td><td>${H(l.project_name)}<div class="muted">${H(l.category)} - ${l.source}</div></td><td>${badge(l.status, l.status_label)}</td><td>${money(l.expected_amount)}</td><td>${fdate(l.created_at)}</td><td><button class="btn sm" data-id="${l.id}">Open</button></td></tr>`).join('')}</table>` : '<span class="muted">Nothing here.</span>';
    pager($('#pg'), d.total, st.page, 15, (p) => { st.page = p; load(); });
    $$('#lt button[data-id]').forEach((b) => (b.onclick = () => openListing(b.dataset.id, load)));
  });
  $('#fs').onchange = (e) => { st.status = e.target.value; st.page = 1; load(); };
  let t; $('#q').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; st.page = 1; load(); }, 300); };
  load();
};
const openListing = guard(async (id, reload) => {
  const x = await A('/listings/' + id); const l = x.listing;
  const open = ['pending_review', 'under_review'].includes(l.status);
  const m = modal(`<h2>${H(l.code)} ${badge(l.status, l.status_label)}</h2><p>User ${l.telegram_id}${l.username ? ' @' + H(l.username) : ''} &middot; ${l.source} &middot; ${l.type}</p>
  <table><tr><td>Project</td><td>${H(l.project_name)}</td></tr><tr><td>Type</td><td>${H(l.category)}</td></tr><tr><td>Created</td><td>${H(l.creation_date).slice(0, 10)} (${l.age_days}d)</td></tr><tr><td>Description</td><td class="pre">${H(l.description)}</td></tr><tr><td>Details</td><td class="pre">${H(l.details)}</td></tr><tr><td>Quoted amount</td><td>${money(l.expected_amount)}</td></tr>${l.payment_amount != null ? `<tr><td>Approved amount</td><td>${money(l.payment_amount)}</td></tr>` : ''}${l.rejection_reason ? `<tr><td>Rejection</td><td>${H(l.rejection_reason)}</td></tr>` : ''}</table>
  ${x.attachments.map((a) => `<img class="shot" src="/api/attachments/${a.id}" alt="Screenshot" style="margin:8px 0">`).join('')}
  <div class="row" id="acts">${l.status === 'pending_review' ? '<button class="btn sm" data-a="review">Mark Under Review</button>' : ''}${open ? '<button class="btn sm primary" data-a="approve">Approve</button><button class="btn sm danger" data-a="reject">Reject</button><button class="btn sm" data-a="request_info">Request Info</button>' : ''}${l.status === 'approved' ? '<button class="btn sm primary" data-a="pay">Mark Payment Completed</button>' : ''}<button class="btn sm" data-a="note">Add note</button></div>
  <h2>History</h2>${x.history.map((h) => `<div>${H(h.to_status)} <span class="muted">${fdate(h.created_at)} ${H(h.reason || '')}</span></div>`).join('')}<h2>Admin notes</h2>${x.notes.map((n) => `<div>${H(n.note)} <span class="muted">${fdate(n.created_at)}</span></div>`).join('') || '<span class="muted">None</span>'}`);
  $$('#acts button', m).forEach((b) => (b.onclick = guard(async () => {
    const a = b.dataset.a; let body = { action: a };
    if (a === 'approve') { const v = await ask('Approve listing', [{ name: 'amount', label: `Payment amount (leave empty for quoted ${money(l.expected_amount)})`, type: 'number', step: '0.01' }]); if (!v) return; body.amount = v.amount || undefined; }
    if (a === 'reject') { const v = await ask('Reject listing', [{ name: 'reason', label: 'Reason (shown to the user)', type: 'textarea' }]); if (!v) return; body.reason = v.reason; }
    if (a === 'request_info') { const v = await ask('Request information', [{ name: 'note', label: 'What is needed? (shown to the user)', type: 'textarea' }]); if (!v) return; body.note = v.note; }
    if (a === 'note') { const v = await ask('Admin note', [{ name: 'note', label: 'Internal note', type: 'textarea' }]); if (!v) return; await A('/notes', { method: 'POST', body: { target_type: 'listing', target_id: l.id, note: v.note } }); toast('Note saved'); return; }
    await A(`/listings/${l.id}/action`, { method: 'POST', body }); m.remove(); toast('Done - user notified'); reload();
  })));
});

S.Withdrawals = async (el) => {
  el.innerHTML = `<div class="row"><select id="fs" style="width:auto"><option value="">All</option>${['pending', 'processing', 'approved', 'rejected', 'paid'].map((s) => `<option>${s}</option>`).join('')}</select><a class="btn sm" href="/api/admin/export/payments.csv">Export CSV</a></div><div class="card tablewrap" id="wt" style="margin-top:12px"></div>`;
  const load = guard(async () => {
    const { items } = await A('/withdrawals?status=' + $('#fs').value);
    $('#wt').innerHTML = items.length ? `<table><tr><th>Date</th><th>User</th><th>Amount</th><th>Pay</th><th>To</th><th>Status</th><th></th></tr>${items.map((w) => `<tr><td>${fdate(w.created_at)}</td><td>${w.telegram_id}</td><td>${money(w.amount)}</td><td>${money(w.net_amount)}</td><td>${H(w.details_mask)}</td><td>${badge(w.status)}</td><td><button class="btn sm" data-id="${w.id}">Open</button></td></tr>`).join('')}</table>` : '<span class="muted">None.</span>';
    $$('#wt button[data-id]').forEach((b) => (b.onclick = guard(async () => {
      const { withdrawal: w } = await A('/withdrawals/' + b.dataset.id); const d = w.details;
      const m = modal(`<h2>Withdrawal ${badge(w.status)}</h2><p>User ${w.telegram_id} &middot; ${money(w.amount)} (fee ${money(w.fee)}) &middot; <b>Pay ${money(w.net_amount)}</b></p><table><tr><td>Holder</td><td>${H(d.holder_name)}</td></tr>${d.method === 'bank' ? `<tr><td>Bank</td><td>${H(d.bank_name)}</td></tr><tr><td>Account</td><td>${H(d.account_number)}</td></tr><tr><td>IFSC</td><td>${H(d.ifsc)}</td></tr>` : `<tr><td>UPI</td><td>${H(d.upi_id)}</td></tr>`}${w.payment_reference ? `<tr><td>Reference</td><td>${H(w.payment_reference)}</td></tr>` : ''}${w.rejection_reason ? `<tr><td>Rejection</td><td>${H(w.rejection_reason)}</td></tr>` : ''}</table><p class="muted">Viewing payout details is recorded in the audit log.</p><div class="row" id="acts">${w.status === 'pending' ? '<button class="btn sm" data-a="process">Mark Processing</button>' : ''}${['pending', 'processing'].includes(w.status) ? '<button class="btn sm primary" data-a="approve">Approve</button>' : ''}${['approved', 'processing'].includes(w.status) ? '<button class="btn sm primary" data-a="pay">Mark Paid</button>' : ''}${['pending', 'processing', 'approved'].includes(w.status) ? '<button class="btn sm danger" data-a="reject">Reject</button>' : ''}</div>`);
      $$('#acts button', m).forEach((x) => (x.onclick = guard(async () => {
        const a = x.dataset.a; const body = { action: a };
        if (a === 'pay') { const v = await ask('Mark as paid', [{ name: 'reference', label: 'Payment reference (UTR / transaction ID)' }]); if (!v) return; body.reference = v.reference; }
        if (a === 'reject') { const v = await ask('Reject withdrawal', [{ name: 'reason', label: 'Reason (shown to the user)', type: 'textarea' }]); if (!v) return; body.reason = v.reason; }
        await A(`/withdrawals/${w.id}/action`, { method: 'POST', body }); m.remove(); toast('Done - user notified'); load();
      })));
    })));
  });
  $('#fs').onchange = load; load();
};

S.Users = async (el) => {
  el.innerHTML = '<div class="row"><input id="q" class="grow" placeholder="Search by Telegram ID or username"><button class="btn primary" id="go">Search</button></div><div class="card tablewrap" id="ut" style="margin-top:12px"></div>';
  const load = guard(async () => {
    const { items } = await A('/users?q=' + encodeURIComponent($('#q').value));
    $('#ut').innerHTML = `<table><tr><th>Telegram ID</th><th>Name</th><th>Status</th><th>Joined</th><th></th></tr>${items.map((u) => `<tr><td>${u.telegram_id}</td><td>${H(u.first_name || '')} ${u.username ? '@' + H(u.username) : ''}</td><td>${badge(u.status === 'active' ? 'approved' : 'rejected', u.status)}</td><td>${fdate(u.created_at)}</td><td><button class="btn sm" data-id="${u.id}">Open</button></td></tr>`).join('')}</table>`;
    $$('#ut button[data-id]').forEach((b) => (b.onclick = () => openUser(b.dataset.id, load)));
  });
  $('#go').onclick = load; $('#q').onkeydown = (e) => { if (e.key === 'Enter') load(); }; load();
};
const openUser = guard(async (id, reload) => {
  const d = await A('/users/' + id); const u = d.user; const w = d.wallet || {};
  const m = modal(`<h2>User ${u.telegram_id} ${badge(u.status === 'active' ? 'approved' : 'rejected', u.status)}</h2><p>${H(u.first_name || '')} ${u.username ? '@' + H(u.username) : ''} &middot; joined ${fdate(u.created_at)}${u.status_reason ? `<br>Reason: ${H(u.status_reason)}` : ''}</p>
  <div class="grid"><div class="stat"><b>${money(w.available)}</b><span>Available</span></div><div class="stat"><b>${money(w.hold)}</b><span>Hold</span></div><div class="stat"><b>${money(w.withdrawn)}</b><span>Withdrawn</span></div></div>
  <div class="row" id="acts" style="margin-top:12px">${u.status === 'active' ? '<button class="btn sm" data-a="suspended">Suspend</button><button class="btn sm danger" data-a="banned">Ban</button>' : '<button class="btn sm primary" data-a="active">Unban / Reactivate</button>'}<button class="btn sm" data-a="adjust">Add / Deduct balance</button><button class="btn sm" data-a="msg">Send message</button><button class="btn sm" data-a="note">Add note</button></div>
  <h2>Listings (${d.listings.length})</h2>${d.listings.slice(0, 10).map((l) => `<div>${H(l.listing_code)} ${H(l.project_name)} ${badge(l.status)}</div>`).join('') || '<span class="muted">None</span>'}
  <h2>Wallet history</h2>${d.transactions.slice(0, 10).map((t) => `<div>TXN-${t.txn_number} ${H(t.description)} ${t.direction === 'credit' ? '+' : '-'}${money(t.amount)} ${badge(t.status)}</div>`).join('') || '<span class="muted">None</span>'}
  <h2>Suspension history</h2>${d.status_history.map((h) => `<div>${H(h.from_status)} to ${H(h.to_status)} <span class="muted">${fdate(h.created_at)} ${H(h.reason || '')}</span></div>`).join('') || '<span class="muted">None</span>'}
  <h2>Notes</h2>${d.notes.map((n) => `<div>${H(n.note)} <span class="muted">${fdate(n.created_at)}</span></div>`).join('') || '<span class="muted">None</span>'}`);
  $$('#acts button', m).forEach((b) => (b.onclick = guard(async () => {
    const a = b.dataset.a;
    if (['suspended', 'banned', 'active'].includes(a)) { const v = a === 'active' ? {} : await ask(`${a === 'banned' ? 'Ban' : 'Suspend'} user`, [{ name: 'reason', label: 'Reason' }]); if (!v) return; await A(`/users/${id}/status`, { method: 'POST', body: { status: a, reason: v.reason } }); }
    if (a === 'adjust') { const v = await ask('Adjust balance', [{ name: 'amount', label: 'Amount (positive to add, negative to deduct)', type: 'number', step: '0.01' }, { name: 'reason', label: 'Audit reason' }]); if (!v) return; await A(`/users/${id}/adjust`, { method: 'POST', body: v }); }
    if (a === 'msg') { const v = await ask('Send Telegram message', [{ name: 'text', label: 'Message', type: 'textarea' }]); if (!v) return; await A(`/users/${id}/message`, { method: 'POST', body: v }); }
    if (a === 'note') { const v = await ask('Admin note', [{ name: 'note', label: 'Note', type: 'textarea' }]); if (!v) return; await A('/notes', { method: 'POST', body: { target_type: 'user', target_id: id, note: v.note } }); }
    m.remove(); toast('Done'); reload();
  })));
});

S.Pricing = async (el) => {
  const { rules } = await A('/pricing');
  el.innerHTML = `<div class="card tablewrap"><table><tr><th>Category</th><th>Age (days)</th><th>Base price</th><th>Reduction %</th><th>Bonus</th><th>Final</th><th>Active</th><th></th></tr>${rules.map((r) => `<tr><td>${H(r.category)}</td><td>${r.min_age_days}-${r.max_age_days}</td><td>${money(r.base_price)}</td><td>${r.reduction_percent}</td><td>${money(r.bonus)}</td><td><b>${money(r.base_price * (1 - r.reduction_percent / 100) + Number(r.bonus))}</b></td><td>${r.active ? 'Yes' : 'No'}</td><td><button class="btn sm" data-e="${r.id}">Edit</button> <button class="btn sm danger" data-d="${r.id}">Delete</button></td></tr>`).join('')}</table></div><button class="btn primary" id="add">Add / update rule</button><p class="muted">A listing gets the rule whose age range matches its age. Prices start at 0 until you set them. Remember the maximum listing age in Settings.</p>`;
  const edit = guard(async (r = {}) => {
    const v = await ask('Pricing rule', [{ name: 'category', label: 'Category', value: r.category }, { name: 'min_age_days', label: 'Min age (days)', type: 'number', value: r.min_age_days ?? 0 }, { name: 'max_age_days', label: 'Max age (days)', type: 'number', value: r.max_age_days ?? 30 }, { name: 'base_price', label: 'Base price', type: 'number', step: '0.01', value: r.base_price ?? '' }, { name: 'reduction_percent', label: 'Age reduction %', type: 'number', step: '0.01', value: r.reduction_percent ?? 0 }, { name: 'bonus', label: 'Bonus', type: 'number', step: '0.01', value: r.bonus ?? 0 }], 'Save');
    if (!v) return; await A('/pricing', { method: 'POST', body: { ...v, active: true } }); S.Pricing(el);
  });
  $('#add').onclick = () => edit();
  $$('button[data-e]').forEach((b) => (b.onclick = () => edit(rules.find((r) => r.id === b.dataset.e))));
  $$('button[data-d]').forEach((b) => (b.onclick = guard(async () => { await A('/pricing/' + b.dataset.d, { method: 'DELETE' }); S.Pricing(el); })));
};

S.Referrals = async (el) => {
  const { items } = await A('/referral-rewards');
  el.innerHTML = `<p class="muted">Reward amount, required listings, eligibility period, campaign dates and limits are in <b>Settings</b> (referral_*).</p><div class="card tablewrap">${items.length ? `<table><tr><th>Date</th><th>User</th><th>Amount</th><th>Status</th><th></th></tr>${items.map((r) => `<tr><td>${fdate(r.created_at)}</td><td>${r.telegram_id}</td><td>${money(r.amount)}</td><td>${badge(r.status === 'credited' ? 'approved' : 'pending', r.status)}</td><td>${r.status === 'pending' ? `<button class="btn sm primary" data-id="${r.id}">Credit</button>` : ''}</td></tr>`).join('')}</table>` : '<span class="muted">No rewards yet.</span>'}</div>`;
  $$('button[data-id]').forEach((b) => (b.onclick = guard(async () => { await A(`/referral-rewards/${b.dataset.id}/credit`, { method: 'POST' }); toast('Credited'); S.Referrals(el); })));
};

S.Channels = async (el) => {
  const { items } = await A('/channels');
  el.innerHTML = `<div class="card tablewrap">${items.length ? `<table><tr><th>Title</th><th>Chat</th><th>URL</th><th>Active</th><th></th></tr>${items.map((c) => `<tr><td>${H(c.title)}</td><td>${H(c.chat_ref)}</td><td>${H(c.url)}</td><td>${c.active ? 'Yes' : 'No'}</td><td><button class="btn sm" data-t="${c.id}" data-a="${c.active}">${c.active ? 'Disable' : 'Enable'}</button> <button class="btn sm" data-u="${c.id}">Edit</button> <button class="btn sm danger" data-d="${c.id}">Remove</button></td></tr>`).join('')}</table>` : '<span class="muted">No channels. Users are not gated.</span>'}</div><button class="btn primary" id="add">Add channel</button><p class="muted">The bot must be an administrator of each channel so Telegram allows membership checks. Turn enforcement on/off with channels_enforced in Settings.</p>`;
  $('#add').onclick = guard(async () => { const v = await ask('Add mandatory channel', [{ name: 'title', label: 'Title' }, { name: 'chat_ref', label: '@username or numeric chat ID' }, { name: 'url', label: 'Join URL (optional for @username)' }], 'Add'); if (!v) return; await A('/channels', { method: 'POST', body: v }); S.Channels(el); });
  $$('button[data-t]').forEach((b) => (b.onclick = guard(async () => { await A('/channels/' + b.dataset.t, { method: 'PUT', body: { active: b.dataset.a !== 'true' } }); S.Channels(el); })));
  $$('button[data-u]').forEach((b) => (b.onclick = guard(async () => { const c = items.find((x) => x.id === b.dataset.u); const v = await ask('Edit channel', [{ name: 'title', label: 'Title', value: c.title }, { name: 'url', label: 'URL', value: c.url }], 'Save'); if (!v) return; await A('/channels/' + c.id, { method: 'PUT', body: v }); S.Channels(el); })));
  $$('button[data-d]').forEach((b) => (b.onclick = guard(async () => { await A('/channels/' + b.dataset.d, { method: 'DELETE' }); S.Channels(el); })));
};

S.Broadcast = async (el) => {
  const { items } = await A('/broadcasts');
  el.innerHTML = `<div class="card"><label>Send to</label><select id="k"><option value="all">All users</option><option value="individual">One user (by Telegram ID)</option></select><div id="tg"></div><label>Content type</label><select id="ct"><option>text</option><option>photo</option><option>video</option><option>document</option></select><label>Media URL (https, for photo/video/document)</label><input id="mu"><label>Text / caption (sent as Telegram message)</label><textarea id="tx"></textarea><label>Buttons (one per line: Label | https://link)</label><textarea id="bt" style="min-height:60px"></textarea><button class="btn primary" id="pv" style="margin-top:12px">Preview recipients</button></div>
  <h2>History</h2><div class="card tablewrap"><table><tr><th>Date</th><th>Type</th><th>Status</th><th>Total</th><th>Sent</th><th>Failed</th><th>Blocked</th><th>Skipped</th></tr>${items.map((b) => `<tr><td>${fdate(b.created_at)}</td><td>${b.kind}/${b.content_type}</td><td>${b.status}</td><td>${b.total}</td><td>${b.sent}</td><td>${b.failed}</td><td>${b.blocked}</td><td>${b.skipped}</td></tr>`).join('')}</table></div>`;
  $('#k').onchange = () => { $('#tg').innerHTML = $('#k').value === 'individual' ? '<label>Telegram ID</label><input id="tid" inputmode="numeric">' : ''; };
  $('#pv').onclick = guard(async () => {
    const body = { kind: $('#k').value, content_type: $('#ct').value, media_url: $('#mu').value || undefined, text: $('#tx').value, buttons: $('#bt').value.split('\n').filter(Boolean).map((l) => { const [text, url] = l.split('|').map((x) => x.trim()); return { text, url }; }) };
    if (body.kind === 'individual') { const f = await A('/users?q=' + encodeURIComponent($('#tid').value)); if (!f.items.length) throw new Error('User not found'); body.target_user_id = f.items[0].id; }
    const p = await A('/broadcasts', { method: 'POST', body });
    const m = modal(`<h2>Confirm broadcast</h2><p>This is a Telegram message (not SMS).</p><p>Recipients: <b>${p.recipients}</b></p><div class="pre card">${H(p.broadcast.text || '(media only)')}</div><div class="row"><button class="btn primary" id="send">Send now</button><button class="btn" id="cx">Cancel</button></div>`);
    $('#cx', m).onclick = guard(async () => { await A(`/broadcasts/${p.broadcast.id}/cancel`, { method: 'POST' }); m.remove(); });
    $('#send', m).onclick = guard(async () => { await A(`/broadcasts/${p.broadcast.id}/confirm`, { method: 'POST' }); m.remove(); toast('Broadcast started'); setTimeout(() => S.Broadcast(el), 1500); });
  });
};

S.Support = async (el) => {
  const { items } = await A('/tickets');
  el.innerHTML = `<div class="card tablewrap">${items.length ? `<table><tr><th>#</th><th>User</th><th>Subject</th><th>Status</th><th>Updated</th><th></th></tr>${items.map((t) => `<tr><td>${t.ticket_no}</td><td>${t.telegram_id}</td><td>${H(t.subject)}</td><td>${badge(t.status === 'closed' ? 'rejected' : t.status === 'answered' ? 'approved' : 'pending', t.status)}</td><td>${fdate(t.updated_at)}</td><td><button class="btn sm" data-id="${t.id}">Open</button></td></tr>`).join('')}</table>` : '<span class="muted">No tickets.</span>'}</div>`;
  $$('button[data-id]').forEach((b) => (b.onclick = guard(async () => {
    const { ticket: t } = await A('/tickets/' + b.dataset.id);
    const m = modal(`<h2>#${t.ticket_no} ${H(t.subject)}</h2>${t.messages.map((x) => `<div class="card"><b>${x.sender}</b> <span class="muted">${fdate(x.created_at)}</span><div class="pre">${H(x.body)}</div></div>`).join('')}<textarea id="rp" placeholder="Reply (sent to the user on Telegram)"></textarea><div class="row" style="margin-top:8px"><button class="btn primary" id="rs">Reply</button><button class="btn" id="rc">Reply and close</button></div>`);
    const send = (close) => guard(async () => { await A(`/tickets/${t.id}/reply`, { method: 'POST', body: { message: $('#rp', m).value, close } }); m.remove(); S.Support(el); });
    $('#rs', m).onclick = send(false); $('#rc', m).onclick = send(true);
  })));
};

S.Settings = async (el) => {
  const { settings } = await A('/settings');
  el.innerHTML = `<div class="card">${Object.entries(settings).map(([k, v]) => `<label>${k}</label>${typeof v === 'boolean' ? `<select data-k="${k}"><option ${v ? 'selected' : ''}>true</option><option ${!v ? 'selected' : ''}>false</option></select>` : `<input data-k="${k}" value="${H(v ?? '')}" placeholder="${v === null ? 'YYYY-MM-DD or empty' : ''}">`}`).join('')}<button class="btn primary" id="sv" style="margin-top:14px">Save settings</button></div>`;
  $('#sv').onclick = guard(async () => { const b = {}; $$('[data-k]').forEach((i) => { b[i.dataset.k] = i.value === '' && settings[i.dataset.k] === null ? null : i.value; }); await A('/settings', { method: 'PUT', body: b }); toast('Saved'); });
};

S.Tutorials = async (el) => {
  const { items } = await A('/tutorials');
  el.innerHTML = `<select id="sl">${items.map((t) => `<option value="${t.slug}">${H(t.title)}</option>`).join('')}</select><div class="card" id="tf" style="margin-top:12px"></div>`;
  const draw = () => { const t = items.find((x) => x.slug === $('#sl').value); $('#tf').innerHTML = `<label>Title</label><input id="ti" value="${H(t.title)}"><label>Description</label><input id="de" value="${H(t.description)}"><label>Video URL (https)</label><input id="vu" value="${H(t.video_url || '')}"><label>Image URLs (one per line, https)</label><textarea id="im">${H((t.image_urls || []).join('\n'))}</textarea><label>Instructions</label><textarea id="in" style="min-height:240px">${H(t.instructions)}</textarea><button class="btn primary" id="sv" style="margin-top:12px">Save</button>`;
    $('#sv').onclick = guard(async () => { await A('/tutorials/' + t.slug, { method: 'PUT', body: { title: $('#ti').value, description: $('#de').value, video_url: $('#vu').value, image_urls: $('#im').value.split('\n').map((x) => x.trim()).filter(Boolean), instructions: $('#in').value } }); toast('Saved'); }); };
  $('#sl').onchange = draw; draw();
};

S.Reports = async (el) => {
  const [d, mo, sync, audit] = await Promise.all([A('/reports/daily'), A('/reports/monthly'), A('/sync'), A('/audit')]);
  const tbl = (rows) => `<table><tr><th>Period</th><th>New users</th><th>Listings</th><th>Approved</th><th>Withdrawals paid</th></tr>${rows.map((r) => `<tr><td>${r.period}</td><td>${r.new_users}</td><td>${r.listings}</td><td>${r.approved}</td><td>${money(r.withdrawals_paid)}</td></tr>`).join('')}</table>`;
  el.innerHTML = `<h2>Daily</h2><div class="card tablewrap">${tbl(d.rows)}</div><h2>Monthly</h2><div class="card tablewrap">${tbl(mo.rows)}</div><h2>Website and bot synchronisation</h2><pre class="card pre">${H(JSON.stringify(sync, null, 2))}</pre><h2>Audit log (latest 100)</h2><div class="card tablewrap"><table><tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th></tr>${audit.items.map((a) => `<tr><td>${fdate(a.created_at)}</td><td>${H(a.admin_telegram_id)}</td><td>${H(a.action)}</td><td>${H(a.target_type || '')} ${H((a.target_id || '').slice(0, 8))}</td></tr>`).join('')}</table></div>`;
};
