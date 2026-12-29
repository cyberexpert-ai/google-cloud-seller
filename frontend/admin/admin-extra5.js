'use strict';
// Admin additions, release 1.9: team and founder pages (photos optional, shown at their own size), live chat inbox, sign-in and site options.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const add = (group, items) => { const g = MENU.find((m) => m[0] === group); if (g) g[1].push(...items); };
  add('COMMUNICATION', [['livechat', 'Live chat inbox']]);
  MENU.push(['COMPANY', [['team', 'Team and founder pages']]]);
  add('SYSTEM', [['signin', 'Sign-in and site options']]);
  const chk = (id, on, text) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>${text}</span></label>`;
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;
  const ov = (html) => { const o = document.createElement('div'); o.id = 'ovx'; o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px'; o.innerHTML = `<div class="card" style="max-width:640px;width:100%;margin:0">${html}</div>`; document.body.appendChild(o); return o; };

  // ================= Team =================
  let T = { q: '', dept: '', page: 1, data: null, sel: new Set() };
  V.team = async () => { T.data = await api(`/team?page=${T.page}&q=${encodeURIComponent(T.q)}&department=${encodeURIComponent(T.dept)}`); return `<h1>Team and founder pages</h1>
    <div class="card"><p>Every person has their own public page at <code>/team/&lt;name&gt;</code>. Photos are optional and are shown at their own size. <b>Only published people are public.</b> The names imported from your planning file are placeholders, so they start unpublished: edit a person, then publish. Please publish real people only.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input id="tq" placeholder="Search name or role" value="${esc(T.q)}" style="max-width:240px"><select id="td" style="max-width:260px"><option value="">All departments</option>${T.data.departments.map((d) => `<option value="${esc(d.department || '')}" ${T.dept === d.department ? 'selected' : ''}>${esc(d.department || 'Other')} (${d.n})</option>`).join('')}</select><button id="tgo" class="sec">Search</button><button id="tnew">Add person</button><button id="tpub" class="sec">Publish selected</button><button id="tunpub" class="sec">Hide selected</button></div></div>
    <div class="card table-wrap"><table><tr><th></th><th>#</th><th>Photo</th><th>Name</th><th>Designation</th><th>Department</th><th>Public</th><th></th></tr>${T.data.rows.map((m) => `<tr><td><input type="checkbox" class="tsel" data-id="${m.id}" style="width:auto" ${T.sel.has(m.id) ? 'checked' : ''}></td><td>${m.sort_order}</td><td>${m.photo_url ? `<img src="${esc(m.photo_url)}" height="36" alt="">` : '-'}</td><td><b>${esc(m.name)}</b>${m.is_founder ? ' (founder)' : ''}</td><td>${esc(m.title)}</td><td>${esc(m.department || '')}</td><td>${m.published ? 'Yes' : 'No'}</td><td><button class="sec tedit" data-id="${m.id}">Edit</button></td></tr>`).join('')}</table>
    <div class="row" style="gap:8px;margin-top:8px"><button class="sec" id="tprev" ${T.page <= 1 ? 'disabled' : ''}>Prev</button><span>Page ${T.page} of ${Math.max(1, Math.ceil(T.data.total / 50))} (${T.data.total} people)</span><button class="sec" id="tnext" ${T.page >= Math.ceil(T.data.total / 50) ? 'disabled' : ''}>Next</button></div></div>`; };
  V.team.bind = () => {
    const go = () => { T.q = q('#tq').value.trim(); T.dept = q('#td').value; T.page = 1; route(); };
    q('#tgo').onclick = go; q('#tq').onkeydown = (e) => { if (e.key === 'Enter') go(); }; q('#td').onchange = go;
    q('#tprev').onclick = () => { T.page--; route(); }; q('#tnext').onclick = () => { T.page++; route(); };
    qa('.tsel').forEach((c) => { c.onchange = () => { const id = Number(c.dataset.id); if (c.checked) T.sel.add(id); else T.sel.delete(id); }; });
    const bulk = async (p) => { if (!T.sel.size) return alert('Tick people first'); try { await api('/team-publish', { method: 'POST', body: { ids: [...T.sel], published: p } }); T.sel.clear(); route(); } catch (e) { fail(e); } };
    q('#tpub').onclick = () => bulk(true); q('#tunpub').onclick = () => bulk(false);
    q('#tnew').onclick = () => teamForm(null);
    qa('.tedit').forEach((b) => { b.onclick = () => teamForm(T.data.rows.find((r) => r.id === Number(b.dataset.id))); });
  };
  function teamForm(m) {
    const nu = !m; m = m || { name: '', title: '', department: '', bio: '', published: false, is_founder: false, sort_order: 1000, links: {}, photo_url: null };
    const o = ov(`<h2>${nu ? 'Add person' : 'Edit ' + esc(m.name)}</h2>${inp('tn', 'Name', m.name)}${inp('tt', 'Designation', m.title)}${inp('td2', 'Department', m.department || '')}<label>About (optional, max 2000 characters)</label><textarea id="tb" rows="4">${esc(m.bio || '')}</textarea>
      <div class="row" style="gap:10px"><div style="flex:1">${inp('ts', 'Order (small = first)', m.sort_order, 'type="number"')}</div><div style="flex:1;align-self:end">${chk('tp', m.published, 'Public')}</div></div>${chk('tf', m.is_founder, 'Founder (shown first)')}
      ${inp('tl1', 'LinkedIn (https://...)', (m.links || {}).linkedin || '')}${inp('tl2', 'X / Twitter (https://...)', (m.links || {}).x || '')}${inp('tl3', 'Website (https://...)', (m.links || {}).website || '')}${inp('tl4', 'Email', (m.links || {}).email || '')}
      ${nu ? '<p><small>Save first, then add a photo.</small></p>' : `<label>Photo (optional, PNG/JPEG/WEBP, max 5 MB, kept at its own size)</label><div class="row" style="gap:10px;align-items:center;flex-wrap:wrap">${m.photo_url ? `<img src="${esc(m.photo_url)}" style="max-height:90px"> <small>${m.photo_w} x ${m.photo_h}px</small>` : '<small>No photo</small>'}<input type="file" id="tph" accept="image/png,image/jpeg,image/webp"><button class="sec" id="tphup">Upload</button>${m.photo_url ? '<button class="sec" id="tphdel">Remove photo</button>' : ''}</div>`}
      <div class="row" style="gap:8px;margin-top:12px"><button id="tsave">Save</button><button class="sec" id="tcancel">Close</button>${nu ? '' : '<button class="sec" id="tdel" style="margin-left:auto;color:#b91c1c">Delete person</button>'}<span id="tmsg"></span></div>`);
    q('#tcancel').onclick = () => o.remove();
    q('#tsave').onclick = async () => {
      const body = { name: q('#tn').value, title: q('#tt').value, department: q('#td2').value, bio: q('#tb').value, sort_order: q('#ts').value, published: q('#tp').checked, is_founder: q('#tf').checked, links: { linkedin: q('#tl1').value, x: q('#tl2').value, website: q('#tl3').value, email: q('#tl4').value } };
      try { await api(nu ? '/team' : `/team/${m.id}`, { method: nu ? 'POST' : 'PUT', body }); o.remove(); route(); } catch (e) { fail(e); }
    };
    if (!nu) {
      q('#tphup').onclick = async () => { const f = q('#tph').files[0]; if (!f) return alert('Choose a photo'); const fd = new FormData(); fd.append('file', f); try { const r = await api(`/team/${m.id}/photo`, { method: 'POST', body: fd }); q('#tmsg').textContent = `Photo saved (${r.w} x ${r.h}px)`; setTimeout(() => { o.remove(); route(); }, 700); } catch (e) { fail(e); } };
      const d = q('#tphdel'); if (d) d.onclick = async () => { try { await api(`/team/${m.id}/photo`, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } };
      q('#tdel').onclick = async () => { if (!confirm(`Delete ${m.name} and their page?`)) return; try { await api(`/team/${m.id}`, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } };
    }
  }

  // ================= Live chat =================
  let LC = { status: 'open', id: null, timer: null };
  V.livechat = async () => {
    const [s, list] = await Promise.all([api('/livechat-settings'), api(`/livechat?status=${LC.status}`)]);
    return `<h1>Live chat inbox</h1><div class="card"><h2>Settings</h2>${chk('lce', s.livechat_enabled !== false, 'Live chat switched on (visitors need no login)')}${inp('lcw', 'First automatic reply', s.livechat_welcome)}${inp('lco', 'Note shown before the first message', s.livechat_offline)}${inp('lcwa', 'WhatsApp SUPPORT number with country code (human help; shows a Chat on WhatsApp button)', s.support_whatsapp, 'placeholder="919876543210"')}${inp('lcwl', 'WhatsApp LISTING number with country code (the bot number where users create listings; overrides WHATSAPP_BUSINESS_NUMBER)', s.whatsapp_listing_number, 'placeholder="919812345678"')}<div class="row" style="margin-top:8px"><button id="lcsave">Save settings</button><span id="lcm"></span></div></div>
    <div class="row" style="gap:8px;margin:12px 0"><button class="${LC.status === 'open' ? '' : 'sec'}" id="lco1">Open chats</button><button class="${LC.status === 'closed' ? '' : 'sec'}" id="lco2">Closed</button></div>
    <div style="display:grid;grid-template-columns:minmax(220px,320px) 1fr;gap:12px"><div class="card" style="max-height:70vh;overflow:auto" id="lclist">${list.rows.map((c) => `<div class="lci" data-id="${c.id}" style="padding:8px;border-bottom:1px solid #e5e7eb;cursor:pointer"><b>${esc(c.full_name || c.guest_name || 'Guest')}</b> ${c.unread_admin ? `<span style="background:#f97316;color:#fff;border-radius:99px;padding:1px 7px;font-size:11px">${c.unread_admin}</span>` : ''}<br><small>${esc(c.email || c.guest_contact || '')}</small><br><small>${esc(String(c.last_body || '').slice(0, 60))}</small>${c.tags ? `<br>${String(c.tags).split(',').map((x) => `<span class="lctag">${esc(x)}</span>`).join('')}` : ''}</div>`).join('') || '<p>No chats.</p>'}</div>
    <div class="card" id="lcview"><p>Select a chat.</p></div></div>`;
  };
  V.livechat.bind = () => {
    q('#lcsave').onclick = async () => { try { await api('/livechat-settings', { method: 'PUT', body: { livechat_enabled: q('#lce').checked, livechat_welcome: q('#lcw').value, livechat_offline: q('#lco').value, support_whatsapp: q('#lcwa').value, whatsapp_listing_number: q('#lcwl').value } }); q('#lcm').textContent = 'Saved'; } catch (e) { fail(e); } };
    q('#lco1').onclick = () => { LC.status = 'open'; LC.id = null; route(); }; q('#lco2').onclick = () => { LC.status = 'closed'; LC.id = null; route(); };
    const draw = async (id) => {
      LC.id = id; const [d, canned] = await Promise.all([api(`/livechat/${id}`), api('/canned').catch(() => [])]); const v = q('#lcview'); if (!v) return;
      v.innerHTML = `<h2>${esc(d.chat.who)} <small>${esc(d.chat.email || d.chat.contact || '')}</small></h2><div id="lcmsgs" style="max-height:48vh;overflow:auto;display:grid;gap:6px;padding:6px 0">${d.messages.map((m) => `<div style="justify-self:${m.sender === 'admin' ? 'end' : 'start'};max-width:80%;background:${m.sender === 'admin' ? '#d1fae5' : m.sender === 'system' ? '#f1f5f9' : '#fff'};border:1px solid #e5e7eb;border-radius:12px;padding:7px 11px;white-space:pre-wrap">${esc(m.body)}<br><small>${m.sender} · ${new Date(m.at).toLocaleString()}</small></div>`).join('')}</div>
        <div class="lcq">${canned.map((c, i) => `<button type="button" class="sec lcc" data-i="${i}" title="${esc(c.body)}">${esc(c.title)}</button>`).join('')}</div><textarea id="lcr" rows="2" placeholder="Reply"></textarea><div class="row" style="gap:8px;margin-top:6px"><button id="lcsend">Send reply</button><button class="sec" id="lcst">${d.chat.status === 'open' ? 'Close chat' : 'Reopen'}</button><button class="sec" id="lcdel" style="color:#b91c1c">Delete</button><a class="sec" style="padding:8px 12px;border-radius:8px" id="lctx" href="/api/admin/livechat/${id}/transcript">Transcript</a></div>
        <div class="lcmeta"><input id="lctg" placeholder="Tags, comma separated (payment, urgent)" value="${esc(d.chat.tags || '')}"><input id="lcnt" placeholder="Private note (visitors never see this)" value="${esc(d.chat.note || '')}"><button class="sec" id="lcms">Save tags and note</button></div>`;
      const box = q('#lcmsgs'); box.scrollTop = box.scrollHeight;
      qa('.lcc').forEach((b) => { b.onclick = () => { const r = q('#lcr'); r.value = (r.value ? r.value + '\n' : '') + canned[Number(b.dataset.i)].body; r.focus(); }; });
      q('#lcms').onclick = async () => { try { await api(`/livechat/${id}/meta`, { method: 'PUT', body: { tags: q('#lctg').value, note: q('#lcnt').value } }); q('#lcms').textContent = 'Saved'; } catch (e) { fail(e); } };
      q('#lcsend').onclick = async () => { const t = q('#lcr').value.trim(); if (!t) return; try { await api(`/livechat/${id}/reply`, { method: 'POST', body: { body: t } }); draw(id); } catch (e) { fail(e); } };
      q('#lcst').onclick = async () => { try { await api(`/livechat/${id}/status`, { method: 'POST', body: { status: d.chat.status === 'open' ? 'closed' : 'open' } }); route(); } catch (e) { fail(e); } };
      q('#lcdel').onclick = async () => { if (!confirm('Delete this chat?')) return; try { await api(`/livechat/${id}`, { method: 'DELETE' }); LC.id = null; route(); } catch (e) { fail(e); } };
    };
    qa('.lci').forEach((el) => { el.onclick = () => draw(Number(el.dataset.id)); });
    if (LC.id) draw(LC.id);
    clearInterval(LC.timer); LC.timer = setInterval(() => { if (!/livechat/.test(location.hash)) return clearInterval(LC.timer); if (LC.id && !document.activeElement.matches('textarea')) draw(LC.id); }, 7000);
  };

  // ================= Sign-in and site options =================
  V.signin = async () => {
    const s = await api('/signin-options'); const f = s.firebase; const site = s.site;
    return `<h1>Sign-in and site options</h1>
    <div class="card"><h2>Sign-in methods</h2><p>Only the methods you switch on appear on the login and register pages. All of them run through Firebase Authentication.</p>
      ${chk('m_email', s.methods.email, 'Email and password (with verification link)')}${chk('m_google', s.methods.google, 'Google')}${chk('m_phone', s.methods.phone, 'Phone number with SMS OTP (no password)')}${chk('m_github', s.methods.github, 'GitHub')}${chk('m_facebook', s.methods.facebook, 'Facebook')}
      <p><small>For each method, enable the provider in Firebase console &rarr; Authentication &rarr; Sign-in method. GitHub and Facebook also need an OAuth app (client id and secret created on github.com / developers.facebook.com) and Firebase's callback URL pasted into it. People who sign in without an email get an account without email updates until they add one.</small></p></div>
    <div class="card"><h2>Phone OTP (Firebase SMS)</h2><p>Choose when a mobile number must be verified with an SMS code. This works whichever way the person signs up (email or Google).</p>
      <label>Verification</label><select id="po"><option value="off" ${s.phone_otp_mode === 'off' ? 'selected' : ''}>Off</option><option value="register" ${s.phone_otp_mode === 'register' ? 'selected' : ''}>New accounts must verify a phone number</option><option value="login" ${s.phone_otp_mode === 'login' ? 'selected' : ''}>Every account must have a verified phone (existing users are asked at next login)</option></select>
      <p><small>Before you switch this on: in the Firebase console enable <b>Authentication &rarr; Sign-in method &rarr; Phone</b>, make sure your website address is in Authorized domains, and note that SMS to real numbers needs the Blaze plan. Each phone number can belong to one account only. Email OTP is not offered by Firebase, so email sign-in keeps the verification link.</small></p></div>
    <div class="card"><h2>Firebase status</h2><p>Web config present: <b>${f.webConfig ? 'yes' : 'no'}</b><br>Project: <b>${esc(f.projectId || 'not set')}</b><br>Server mode: <b>${esc(f.mode)}</b>${f.keyProblem ? `<br><span style="color:#b45309">${esc(f.keyProblem)}</span>` : ''}${f.error ? `<br><span style="color:#b91c1c">${esc(f.error)}</span>` : ''}</p><p><small>"project-id-only" still verifies sign-ins. A service-account key is optional.</small></p></div>
    <div class="card"><h2>Footer and identity</h2>${chk('sm', site.made_in_india, 'Show "Made in India"')}${inp('sp', 'Presented by', site.presented_by)}${chk('se', site.supported_by_enabled, 'Show a "Supported by" line (text only, no logos)')}${inp('sl', 'Label', site.supported_by_label)}${inp('sn', 'Names, separated by commas', site.supported_by_names)}<p><small>Only show a "Supported by" line for organisations that have actually agreed to it. Using someone's name without their permission can mislead visitors and may create legal trouble.</small></p></div>
    <div class="row" style="margin-top:10px"><button id="sisave">Save</button><span id="sim"></span></div>`;
  };
  V.signin.bind = () => {
    q('#sisave').onclick = async () => { try { await api('/signin-options', { method: 'PUT', body: { methods: { email: q('#m_email').checked, google: q('#m_google').checked, phone: q('#m_phone').checked, github: q('#m_github').checked, facebook: q('#m_facebook').checked }, phone_otp_mode: q('#po').value, site: { made_in_india: q('#sm').checked, presented_by: q('#sp').value, supported_by_enabled: q('#se').checked, supported_by_label: q('#sl').value, supported_by_names: q('#sn').value } } }); q('#sim').textContent = 'Saved'; } catch (e) { fail(e); } };
  };
})();
