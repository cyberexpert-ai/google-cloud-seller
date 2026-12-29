'use strict';
// Admin additions, release 2.1: quick overview, to-do list, canned replies, feedback inbox, notes on users, CSV exports, site notice, Ctrl+K quick jump.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const n = (v) => Number(v) || 0;
  const when = (d) => { try { return new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  MENU.splice(1, 0, ['TOOLS', [['overview', 'Quick Overview'], ['todo', 'To-do List'], ['feedback', 'Feedback Inbox'], ['usernotes', 'Notes on Users'], ['canned', 'Canned Replies'], ['csvx', 'CSV Exports'], ['notice', 'Site Notice Banner']]]);
  const stat = (l, v, sub, href) => `<a class="card a6s" ${href ? `href="#/${href}"` : ''}><small>${l}</small><h2>${v}</h2>${sub ? `<small>${sub}</small>` : ''}</a>`;

  V.overview = async () => {
    const o = await api('/overview');
    return `<h1>Quick overview</h1><p>Everything that needs a person, at a glance. Press <kbd>Ctrl</kbd> + <kbd>K</kbd> to jump to any page.</p><div class="grid a6g">
      ${stat('Listings to review', o.listings.pending, `${o.listings.today} new today`, 'listings')}${stat('Withdrawals waiting', o.withdrawals.pending, '₹' + n(o.withdrawals.pending_amount).toLocaleString('en-IN'), 'withdrawals')}
      ${stat('Open tickets', o.tickets.open, '', 'tickets')}${stat('Live chats open', o.chats.open, `${o.chats.waiting} waiting for a reply`, 'livechat')}
      ${stat('New feedback', o.feedback.fresh, o.feedback.rating ? `average ${o.feedback.rating} of 5` : '', 'feedback')}${stat('Open to-dos', o.tasks.open, '', 'todo')}
      ${stat('Users', o.users.total, `${o.users.today} today, ${o.users.week} this week`, 'users')}${stat('Paid out, last 7 days', '₹' + n(o.withdrawals.paid_week).toLocaleString('en-IN'), '', 'withdrawals')}</div>`;
  };

  let TODO = [];
  V.todo = async () => { TODO = await api('/tasks'); return `<h1>To-do list</h1><div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><input id="tdt" placeholder="What needs doing?" style="flex:1;min-width:200px"><input id="tdd" type="date" style="max-width:170px"><button id="tda">Add</button></div></div>
    <div class="card">${TODO.length ? TODO.map((t) => `<div class="row a6t" style="gap:10px;padding:8px 0;border-bottom:1px solid #e5e7eb"><input type="checkbox" data-d="${t.id}" ${t.done ? 'checked' : ''} style="width:auto"><span style="flex:1;${t.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(t.title)} ${t.due ? `<small>due ${esc(String(t.due).slice(0, 10))}</small>` : ''}</span><button class="sec" data-x="${t.id}">Delete</button></div>`).join('') : '<p>Nothing to do. Nice.</p>'}</div>`; };
  V.todo.bind = () => {
    q('#tda').onclick = async () => { try { await api('/tasks', { method: 'POST', body: { title: q('#tdt').value, due: q('#tdd').value || undefined } }); route(); } catch (e) { fail(e); } };
    qa('[data-d]').forEach((c) => { c.onchange = async () => { try { await api('/tasks/' + c.dataset.d, { method: 'PUT', body: { done: c.checked } }); route(); } catch (e) { fail(e); } }; });
    qa('[data-x]').forEach((b) => { b.onclick = async () => { try { await api('/tasks/' + b.dataset.x, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  let CR = [];
  V.canned = async () => { CR = await api('/canned'); return `<h1>Canned replies</h1><p>Ready answers. They show as buttons above the reply box in the Live chat inbox.</p><div class="card"><input id="crt" placeholder="Short title" maxlength="60"><textarea id="crb" rows="3" placeholder="Reply text" maxlength="1000"></textarea><div class="row" style="margin-top:8px"><button id="cra">Add reply</button></div></div>
    ${CR.map((c) => `<div class="card"><b>${esc(c.title)}</b><p style="white-space:pre-wrap">${esc(c.body)}</p><div class="row" style="gap:8px"><button class="sec" data-e="${c.id}">Edit</button><button class="sec" data-x="${c.id}" style="color:#b91c1c">Delete</button></div></div>`).join('')}`; };
  V.canned.bind = () => {
    q('#cra').onclick = async () => { try { await api('/canned', { method: 'POST', body: { title: q('#crt').value, body: q('#crb').value } }); route(); } catch (e) { fail(e); } };
    qa('[data-e]').forEach((b) => { b.onclick = async () => { const c = CR.find((x) => String(x.id) === b.dataset.e); const t = prompt('Title', c.title); if (t === null) return; const body = prompt('Reply text', c.body); if (body === null) return; try { await api('/canned/' + c.id, { method: 'PUT', body: { title: t, body } }); route(); } catch (e) { fail(e); } }; });
    qa('[data-x]').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this reply?')) return; try { await api('/canned/' + b.dataset.x, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  let FB = { status: '' };
  V.feedback = async () => { const rows = await api('/feedback' + (FB.status ? '?status=' + FB.status : '')); FB.rows = rows;
    return `<h1>Feedback inbox</h1><div class="row" style="gap:8px;margin-bottom:10px">${['', 'new', 'planned', 'done', 'declined'].map((s) => `<button class="${FB.status === s ? '' : 'sec'}" data-s="${s}">${s || 'All'}</button>`).join('')}</div>
    ${rows.map((r) => `<div class="card"><b>${esc(r.kind)}</b> ${r.rating ? `<small>${r.rating}/5</small>` : ''} <small>${esc(r.full_name || '')} ${esc(r.email || '')} - ${when(r.created_at)}</small><p style="white-space:pre-wrap">${esc(r.body)}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><select data-st="${r.id}" style="max-width:150px">${['new', 'planned', 'done', 'declined'].map((s) => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><input data-nt="${r.id}" placeholder="Reply note shown to the user" value="${esc(r.admin_note || '')}" style="flex:1;min-width:200px"><button class="sec" data-sv="${r.id}">Save</button></div></div>`).join('') || '<div class="card">No feedback here.</div>'}`; };
  V.feedback.bind = () => {
    qa('[data-s]').forEach((b) => { b.onclick = () => { FB.status = b.dataset.s; route(); }; });
    qa('[data-sv]').forEach((b) => { b.onclick = async () => { const id = b.dataset.sv; try { await api('/feedback/' + id, { method: 'PUT', body: { status: q(`[data-st="${id}"]`).value, admin_note: q(`[data-nt="${id}"]`).value } }); b.textContent = 'Saved'; } catch (e) { fail(e); } }; });
  };

  let UN = null;
  V.usernotes = async () => `<h1>Notes on users</h1><p>Private notes for the team. Users never see them.</p><div class="card"><div class="row" style="gap:8px"><input id="unq" placeholder="User email or id" style="flex:1"><button id="ung">Find</button></div></div><div id="unr">${UN ? unView(UN) : ''}</div>`;
  const unView = (d) => `<div class="card"><h2>${esc(d.user.full_name)} <small>${esc(d.user.email)}</small></h2><textarea id="unb" rows="2" placeholder="Add a note" maxlength="1000"></textarea><div class="row" style="margin-top:8px"><button id="una">Add note</button></div></div>${d.notes.map((x) => `<div class="card"><p style="white-space:pre-wrap">${esc(x.body)}</p><small>${esc(x.admin || 'admin')} - ${when(x.created_at)}</small> <button class="sec" data-nx="${x.id}">Delete</button></div>`).join('') || '<div class="card">No notes yet.</div>'}`;
  V.usernotes.bind = () => {
    const wire = () => {
      const a = q('#una'); if (a) a.onclick = async () => { try { await api('/user-notes', { method: 'POST', body: { user_id: UN.user.id, body: q('#unb').value } }); await find(UN.user.email); } catch (e) { fail(e); } };
      qa('[data-nx]').forEach((b) => { b.onclick = async () => { try { await api('/user-notes/' + b.dataset.nx, { method: 'DELETE' }); await find(UN.user.email); } catch (e) { fail(e); } }; });
    };
    const find = async (k) => { try { UN = await api('/user-notes?user=' + encodeURIComponent(k)); q('#unr').innerHTML = unView(UN); wire(); } catch (e) { fail(e); } };
    q('#ung').onclick = () => find(q('#unq').value.trim()); q('#unq').onkeydown = (e) => { if (e.key === 'Enter') find(q('#unq').value.trim()); }; wire();
  };

  V.csvx = async () => { const list = await api('/export2'); return `<h1>CSV exports</h1><p>Each download is recorded in the audit log. Spreadsheet formulas in the data are neutralised.</p><div class="grid">${[['/api/admin/export/payments', 'Payments'], ['/api/admin/export/listings', 'Listings'], ['/api/admin/export/withdrawals', 'Withdrawals']].concat(list.map((k) => [`/api/admin/export2/${k}`, k[0].toUpperCase() + k.slice(1)])).map(([u, l]) => `<a class="card a6s" href="${u}"><h2>${l}</h2><small>Download CSV</small></a>`).join('')}</div>`; };

  V.notice = async () => { const s = await api('/notice'); return `<h1>Site notice banner</h1><p>One line shown at the top of the seller app for every signed-in user. Good for maintenance or offers.</p><div class="card"><label class="row" style="gap:8px"><input type="checkbox" id="nte" ${s.enabled ? 'checked' : ''} style="width:auto"> <span>Show the banner</span></label><label>Text (up to 300 characters)</label><input id="ntt" maxlength="300" value="${esc(s.text)}"><label>Style</label><select id="ntl">${[['info', 'Blue (information)'], ['warn', 'Yellow (warning)'], ['ok', 'Green (good news)']].map(([k, t]) => `<option value="${k}" ${s.level === k ? 'selected' : ''}>${t}</option>`).join('')}</select><div class="row" style="margin-top:10px"><button id="nts">Save</button><span id="ntm"></span></div></div>`; };
  V.notice.bind = () => { q('#nts').onclick = async () => { try { await api('/notice', { method: 'PUT', body: { enabled: q('#nte').checked, text: q('#ntt').value, level: q('#ntl').value } }); q('#ntm').textContent = ' Saved'; } catch (e) { fail(e); } }; };

  // ---- Ctrl+K quick jump ----
  let pal = null; const close = () => { if (pal) { pal.remove(); pal = null; } };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || !A.admin) return; e.preventDefault(); if (pal) return close();
    const items = MENU.flatMap(([g, l]) => l.map(([k, t]) => ({ k, t, g })));
    pal = document.createElement('div'); pal.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;padding:12vh 14px';
    pal.innerHTML = '<div style="background:#fff;color:#0f172a;border-radius:16px;width:100%;max-width:480px;padding:12px;box-shadow:0 30px 80px rgba(0,0,0,.35)"><input id="apq" placeholder="Jump to..." autocomplete="off" style="width:100%;margin-bottom:8px"><div id="apl"></div></div>';
    document.body.appendChild(pal); const inp = pal.querySelector('#apq'); const box = pal.querySelector('#apl'); let sel = 0; let cur = [];
    const draw = () => { const t = inp.value.trim().toLowerCase(); cur = items.filter((i) => !t || i.t.toLowerCase().includes(t) || i.g.toLowerCase().includes(t)).slice(0, 12); sel = Math.min(sel, Math.max(0, cur.length - 1)); box.innerHTML = cur.map((i, x) => `<a href="#/${i.k}" style="display:flex;justify-content:space-between;padding:9px 11px;border-radius:9px;color:inherit;text-decoration:none;${x === sel ? 'background:#ecfdf5' : ''}"><b>${esc(i.t)}</b><small>${esc(i.g)}</small></a>`).join('') || '<p style="padding:8px">No match.</p>'; };
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = (ev) => { if (ev.key === 'ArrowDown') { sel = Math.min(cur.length - 1, sel + 1); draw(); ev.preventDefault(); } else if (ev.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); ev.preventDefault(); } else if (ev.key === 'Enter' && cur[sel]) { location.hash = '#/' + cur[sel].k; close(); } };
    pal.onclick = (ev) => { if (ev.target === pal || ev.target.closest('a')) close(); }; draw(); inp.focus();
  });
})();
