'use strict';
// Admin additions, release 1.6 (loaded after admin-extra2.js): unsaved-changes Save bar, gift card store, SEO templates.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;
  const chk = (id, on, text) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>${text}</span></label>`;
  const fd = (o) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null) f.append(k, v); }); return f; };
  const add = (group, items) => { const g = MENU.find((m) => m[0] === group); if (g) g[1].push(...items); };
  add('FINANCE', [['giftstore', 'Gift Card Store']]);

  // ================= sticky Save bar =================
  const dirty = new Set();
  const bar = document.createElement('div');
  bar.id = 'savebar'; bar.hidden = true;
  bar.innerHTML = '<span id="sbmsg">You have unsaved changes</span><span class="row"><button type="button" class="sec" id="sbno">Discard</button><button type="button" id="sbyes">Save changes</button></span>';
  document.body.appendChild(bar);
  const st = document.createElement('style');
  st.textContent = '#savebar{position:fixed;left:50%;transform:translateX(-50%);bottom:16px;z-index:60;display:flex;gap:16px;align-items:center;justify-content:space-between;max-width:min(680px,calc(100vw - 24px));width:100%;padding:12px 16px;border-radius:14px;background:#0f172a;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.3);animation:sbin .25s ease}#savebar[hidden]{display:none}#savebar button{margin:0}#savebar .sec{background:transparent;color:#fff;border:1px solid #475569}@keyframes sbin{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}#saved-toast{position:fixed;right:16px;top:16px;background:#0a8f5a;color:#fff;padding:10px 16px;border-radius:10px;z-index:70}.gs-img{max-width:90px;max-height:56px;object-fit:contain;border-radius:6px;border:1px solid #e3e9f0;background:#fff}';
  document.head.appendChild(st);
  const prune = () => { dirty.forEach((f) => { if (!f.isConnected) dirty.delete(f); }); bar.hidden = dirty.size === 0; if (dirty.size) q('#sbmsg').textContent = `You have unsaved changes${dirty.size > 1 ? ` in ${dirty.size} forms` : ''}`; };
  const track = (e) => {
    const f = e.target.closest && e.target.closest('#view form'); if (!f || f.closest('.modal') || e.target.type === 'file' && !f.querySelector('button')) return;
    if (!f.querySelector('button:not([type=button])') ) return;
    dirty.add(f); prune();
  };
  document.addEventListener('input', track); document.addEventListener('change', track);
  q('#sbyes').onclick = () => {
    const f = Array.from(dirty).filter((x) => x.isConnected).pop(); if (!f) return prune();
    if (!f.checkValidity()) { f.reportValidity(); return; }
    q('#sbyes').disabled = true; f.requestSubmit(); setTimeout(() => { q('#sbyes').disabled = false; dirty.delete(f); prune(); }, 900);
  };
  q('#sbno').onclick = () => { dirty.clear(); prune(); route(); };
  window.addEventListener('hashchange', () => { dirty.clear(); prune(); });
  setInterval(prune, 700);
  window.addEventListener('beforeunload', (e) => { if (dirty.size) { e.preventDefault(); e.returnValue = ''; } });

  // ================= gift card store =================
  V.giftstore = async () => {
    const d = await api('/gift-store'); window.__gs = d;
    const rows = d.brands.map((b) => `<tr><td><img class="gs-img" src="/gift-card-images/${esc(b.slug)}/${esc(b.slug.toUpperCase())}-${(b.denominations || d.denominations)[0]}.${esc(b.image_ext)}" alt="" onerror="this.style.visibility='hidden'"></td><td><b>${esc(b.name)}</b></td><td><span class="mono">gift-card-images/${esc(b.slug)}/${esc(b.slug.toUpperCase())}-500.${esc(b.image_ext)}</span></td><td>${b.active ? 'Yes' : 'No'}</td><td>${esc((d.providers.find((p) => p.id === b.provider_id) || {}).name || 'Manual')}</td><td>${b.denominations ? b.denominations.map((x) => money(x)).join(', ') : '<small>Global list</small>'}</td><td class="row"><button type="button" class="sec gse" data-id="${b.id}">Edit</button><button type="button" class="danger gsd" data-id="${b.id}">Delete</button></td></tr>`);
    return `<h1>Gift card store</h1><p>Users see these brands and fixed values when they withdraw to a gift card. Every active brand and value becomes one card automatically. Prices above the maximum set under Gift Card Withdrawals are hidden from users.</p>
    <form id="gsden" class="card"><h2>Denominations (global list)</h2><label>Values in rupees, separated by commas</label><textarea id="gsd" rows="3">${esc(d.denominations.join(', '))}</textarea><div class="err" id="gsderr"></div><div class="row"><button>Save denominations</button><button type="button" class="sec" id="gsreset">Use default list</button></div></form>
    <div class="card"><h2>Card pictures</h2><p>Put each picture in your GitHub repository and redeploy. Use this exact pattern:</p><p><span class="mono">gift-card-images/&lt;folder&gt;/&lt;FOLDER&gt;-&lt;value&gt;.png</span></p><p>Example: <span class="mono">gift-card-images/ajio/AJIO-500.png</span>, <span class="mono">gift-card-images/ajio/AJIO-1000.png</span>. The folder is lowercase, the file name is uppercase, and the value has no comma or rupee sign. The card is shown at the picture's own size and shape. If a picture is missing, a plain card is drawn instead.</p></div>
    <div id="gsform"></div><button type="button" id="gsnew">Add brand</button>${table(['Picture', 'Brand', 'File name pattern', 'Active', 'Fulfilment', 'Values', ''], rows)}`;
  };
  V.giftstore.bind = () => {
    const d = window.__gs;
    q('#gsden').onsubmit = async (e) => { e.preventDefault(); try { await api('/gift-store/denominations', { method: 'PUT', body: { denominations: q('#gsd').value } }); route(); } catch (x) { q('#gsderr').textContent = x.message; } };
    q('#gsreset').onclick = () => { q('#gsd').value = d.defaults.join(', '); q('#gsd').dispatchEvent(new Event('input', { bubbles: true })); };
    const open = (b = {}) => {
      q('#gsform').innerHTML = `<form id="gsb" class="card"><h2>${b.id ? 'Edit' : 'New'} brand</h2>${inp('gbn', 'Brand name (shown to users)', b.name || '')}${inp('gbs', 'Folder name (lowercase, for example ajio or google-play)', b.slug || '')}
        <label>Picture file type</label><select id="gbx">${['png', 'jpg', 'jpeg', 'webp', 'svg'].map((x) => `<option ${b.image_ext === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        <label>Fulfilment</label><select id="gbp"><option value="">Manual (admin enters the codes)</option>${d.providers.map((p) => `<option value="${p.id}" ${b.provider_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
        ${inp('gbd', 'Own values for this brand (optional, comma separated, blank = global list)', b.denominations ? b.denominations.join(', ') : '')}${inp('gbo', 'Order', b.sort_order ?? 100, 'type="number"')}${chk('gba', b.active !== false, 'Active')}<div class="err" id="gberr"></div><div class="row"><button>Save brand</button><button type="button" class="sec" id="gbc">Cancel</button></div></form>`;
      q('#gbc').onclick = () => { q('#gsform').innerHTML = ''; };
      q('#gsb').onsubmit = async (e) => { e.preventDefault(); try { await api('/gift-store/brands', { method: 'POST', body: { id: b.id, name: q('#gbn').value, slug: q('#gbs').value, image_ext: q('#gbx').value, provider_id: q('#gbp').value || null, denominations: q('#gbd').value, sort_order: Number(q('#gbo').value), active: q('#gba').checked } }); route(); } catch (x) { q('#gberr').textContent = x.message; } };
      q('#gsform').scrollIntoView();
    };
    q('#gsnew').onclick = () => open();
    qa('.gse').forEach((b) => b.onclick = () => open(d.brands.find((x) => x.id === b.dataset.id)));
    qa('.gsd').forEach((b) => b.onclick = async () => { if (!confirm('Remove this brand? Past orders stay in the history.')) return; try { await api('/gift-store/brands/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
  };

  // ================= SEO pages with templates =================
  const _cms = V.cms; const _cmsBind = V.cms.bind;
  V.cms = async (arg) => (arg === 'seo' ? V.seopages() : _cms(arg));
  V.cms.bind = (arg) => (arg === 'seo' ? V.seopages.bind() : _cmsBind(arg));
  const dtl = (d) => (d ? new Date(d).toLocaleString() : '');
  V.seopages = async () => {
    const [r, t] = await Promise.all([api('/cms?kind=seo'), api('/seo-templates')]); window.__seo = r; window.__tpl = t;
    return `<h1>SEO pages</h1><p>Published at /p/your-slug and listed in /sitemap.xml. Choose a template, fill in the fields and preview before publishing. Super Admins can also write their own templates.</p><div id="sform"></div><div class="row"><button type="button" id="snew">New SEO page</button><button type="button" class="sec" id="tnew">New custom template</button></div>
    ${table(['Title', 'Slug', 'Template', 'Status', 'Updated', ''], r.map((p) => `<tr><td>${esc(p.title)}</td><td>/p/${esc(p.slug)}</td><td>${esc((t.templates.find((x) => x.id === p.template_id) || {}).name || 'Plain text')}</td><td>${badge(p.status)}</td><td>${dtl(p.updated_at)}</td><td class="row"><button type="button" class="sec se" data-id="${p.id}">Edit</button>${p.status === 'published' ? `<a class="btn sec" target="_blank" href="/p/${esc(p.slug)}">View</a>` : ''}<button type="button" class="danger sd" data-id="${p.id}">Delete</button></td></tr>`))}
    <h2>Templates</h2>${table(['Name', 'Description', 'Type', ''], t.templates.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.description || '')}</td><td>${x.builtin ? 'Built-in' : 'Custom'}</td><td class="row"><button type="button" class="sec tp" data-id="${x.id}">Preview</button><button type="button" class="sec tc" data-id="${x.id}">${x.builtin ? 'Duplicate' : 'Edit'}</button>${x.builtin ? '' : `<button type="button" class="danger tdel" data-id="${x.id}">Delete</button>`}</td></tr>`))}`;
  };
  V.seopages.bind = () => {
    const tpls = window.__tpl.templates; const ph = window.__tpl.placeholders;
    const preview = async (body) => { try { const r = await api('/seo-templates/preview', { method: 'POST', body }); const w = window.open('', '_blank'); if (!w) return alert('Allow pop-ups to see the preview'); w.document.write(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/landing.css"><link rel="stylesheet" href="/css/legal.css"><link rel="stylesheet" href="/css/seo.css"><body class="legal"><main class="lg-main">${r.html}</main>`); w.document.close(); } catch (x) { fail(x); } };
    const open = (p = {}) => {
      const f = p.fields || {};
      q('#sform').innerHTML = `<form id="sf" class="card"><h2>${p.id ? 'Edit' : 'New'} SEO page</h2><label>Template</label><select id="stpl"><option value="">Plain text (no template)</option>${tpls.map((x) => `<option value="${x.id}" ${p.template_id === x.id ? 'selected' : ''}>${esc(x.name)} - ${esc(x.description || '')}</option>`).join('')}</select>
        ${inp('st', 'Page title (main heading)', p.title || '')}${inp('ss', 'Slug (blank = from title)', p.slug || '')}${inp('sx', 'Subtitle / short summary', p.excerpt || '')}
        <label>Main text (blank line = new paragraph, "## " heading, "- " list items; {{SITE}} = site name)</label><textarea id="sb" rows="10">${esc(p.body || '')}</textarea>
        <label>Points / steps / cards, one per line. For glossary use "Term: definition", for comparison "Left | Right" (first line is the header)</label><textarea id="spt" rows="5">${esc(f.points || '')}</textarea>
        <label>FAQ, one per line as "Question | Answer"</label><textarea id="sfq" rows="5">${esc(f.faq || '')}</textarea>
        ${inp('scb', 'Button text (optional)', f.cta_text || '')}${inp('scu', 'Button link (optional, / path or https:// link)', f.cta_url || '')}
        <label>Cover image (optional)</label><input type="file" id="scv" accept="image/*">${inp('smt', 'SEO title (up to 70 characters)', p.meta_title || '', 'maxlength=70')}${inp('smd', 'SEO description (up to 170 characters)', p.meta_description || '', 'maxlength=170')}${inp('sk', 'Keywords (comma separated)', p.keywords || '')}
        <label>Status</label><select id="sst"><option ${p.status !== 'published' ? 'selected' : ''}>draft</option><option ${p.status === 'published' ? 'selected' : ''}>published</option></select><div class="err" id="serr"></div>
        <div class="row"><button>Save</button><button type="button" class="sec" id="spv">Preview</button><button type="button" class="sec" id="sc">Cancel</button></div></form>`;
      const vals = () => ({ title: q('#st').value, excerpt: q('#sx').value, body: q('#sb').value, template_id: q('#stpl').value, fields: { points: q('#spt').value, faq: q('#sfq').value, cta_text: q('#scb').value, cta_url: q('#scu').value } });
      q('#sc').onclick = () => { q('#sform').innerHTML = ''; };
      q('#spv').onclick = () => preview(vals());
      q('#sf').onsubmit = async (e) => { e.preventDefault(); const v = vals(); try { await api('/cms', { method: 'POST', body: fd({ id: p.id, kind: 'seo', title: v.title, slug: q('#ss').value, excerpt: v.excerpt, body: v.body, template_id: v.template_id, fields: JSON.stringify(v.fields), cover: q('#scv').files[0], meta_title: q('#smt').value, meta_description: q('#smd').value, keywords: q('#sk').value, status: q('#sst').value }) }); route(); } catch (x) { q('#serr').textContent = x.message; } };
      q('#sform').scrollIntoView();
    };
    q('#snew').onclick = () => open();
    qa('.se').forEach((b) => b.onclick = () => open(window.__seo.find((x) => x.id === b.dataset.id)));
    qa('.sd').forEach((b) => b.onclick = async () => { if (!confirm('Delete this page?')) return; try { await api('/cms/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
    qa('.tp').forEach((b) => b.onclick = () => preview({ template_id: b.dataset.id, title: 'Sample page title', excerpt: 'A short summary that explains the page.', body: '## A heading\n\nSome example text goes here.\n\n- First point\n- Second point', fields: { points: 'Fast: Results in minutes\nSafe: Encrypted details\nSimple: Three easy steps', faq: 'Is it free? | Yes, creating an account is free.\nHow long does it take? | Usually a few minutes.', cta_text: 'Get started', cta_url: '/app#/register' } }));
    qa('.tc').forEach((b) => b.onclick = () => {
      const t = tpls.find((x) => x.id === b.dataset.id); const own = !t.builtin;
      q('#sform').innerHTML = `<form id="tf" class="card"><h2>${own ? 'Edit' : 'Duplicate'} template</h2>${inp('tn', 'Template name', own ? t.name : t.name + ' copy')}${inp('td', 'Description', t.description || '')}<label>HTML. Available placeholders: ${ph.map((x) => `<code>{{${x}}}</code>`).join(' ')}</label><textarea id="th" rows="14" class="mono">${esc(t.html)}</textarea><p><small>Scripts, forms and event handlers are removed when saved. Use the classes from seo.css (seo-hero, seo-cards, seo-body, seo-faq) or your own inline styles.</small></p><div class="err" id="terr"></div><div class="row"><button>Save template</button><button type="button" class="sec" id="tpv">Preview</button></div></form>`;
      q('#tpv').onclick = () => preview({ html: q('#th').value, title: 'Sample page title', excerpt: 'A short summary', body: '## Heading\n\nExample text.', fields: { points: 'One: first\nTwo: second', faq: 'Question? | Answer.', cta_text: 'Click me', cta_url: '/' } });
      q('#tf').onsubmit = async (e) => { e.preventDefault(); try { await api('/seo-templates', { method: 'POST', body: { id: own ? t.id : undefined, name: q('#tn').value, description: q('#td').value, html: q('#th').value } }); route(); } catch (x) { q('#terr').textContent = x.message; } };
      q('#sform').scrollIntoView();
    });
    qa('.tdel').forEach((b) => b.onclick = async () => { if (!confirm('Delete this template? Pages using it fall back to plain text.')) return; try { await api('/seo-templates/' + b.dataset.id, { method: 'DELETE' }); route(); } catch (x) { fail(x); } });
    q('#tnew').onclick = () => qa('.tc')[0] && qa('.tc')[0].click();
  };
})();

// Page title in the admin header follows the open section.
(function () {
  const label = () => { const key = (location.hash || '#dashboard').replace(/^#\/?/, '').split('?')[0]; let name = ''; (window.MENU || []).forEach((g) => (g[1] || []).forEach((i) => { if (i[0] === key) name = i[1]; })); const t = document.getElementById('toptitle'); if (t) t.textContent = name || key.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase()) || 'Dashboard'; };
  window.addEventListener('hashchange', () => setTimeout(label, 50)); setInterval(label, 1500);
})();
