'use strict';
// Admin additions, release 2.2: Team Management, departments, company pages, testimonials, blog, SEO manager, redirects, SEO audit, social links.
(function () {
  const q = (s) => document.querySelector(s);
  const qa = (s) => Array.from(document.querySelectorAll(s));
  const fail = (e) => alert(e.message || 'Failed');
  const when = (d) => { try { return new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const chk = (id, on, text) => `<label class="row" style="gap:8px"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} style="width:auto"> <span>${text}</span></label>`;
  const inp = (id, label, v = '', extra = '') => `<label>${label}</label><input id="${id}" value="${esc(v)}" ${extra}>`;
  const ta = (id, label, v = '', rows = 3) => `<label>${label}</label><textarea id="${id}" rows="${rows}">${esc(v)}</textarea>`;
  const ov = (html) => { const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:80;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 12px'; o.innerHTML = `<div class="card" style="max-width:760px;width:100%">${html}</div>`; document.body.appendChild(o); return o; };
  const lines = (a) => (a || []).join('\n');
  const rows3 = (a, k) => (a || []).map((o) => k.map((x) => o[x] || '').join(' | ')).join('\n');
  const parse3 = (t, k) => String(t || '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p.some(Boolean)).map((p) => Object.fromEntries(k.map((x, i) => [x, p[i] || ''])));
  const rm = (g, items) => { const i = MENU.findIndex((x) => x[0] === g); if (i >= 0) MENU[i][1].push(...items); else MENU.push([g, items]); };
  const ci = MENU.findIndex((x) => x[0] === 'COMPANY'); if (ci >= 0) MENU.splice(ci, 1);
  MENU.push(['COMPANY', [['teamx', 'Team Management'], ['depts', 'Departments'], ['cpages', 'Company Pages'], ['testi', 'Testimonials']]]);
  MENU.push(['BLOG AND SEO', [['blogx', 'Blog Posts'], ['seomgr', 'SEO Manager'], ['redir', 'Redirects'], ['seoaudit', 'SEO Audit'], ['social', 'Social and Contact']]]);

  // ================= Team Management =================
  V.teamx = async () => {
    const d = await api('/team?per=200'); const rows = d.rows;
    return `<h1>Team Management</h1><div class="card"><p>Public pages: <a href="/team" target="_blank">/team</a>, <a href="/leadership" target="_blank">/leadership</a>. Profiles marked <b>Demo</b> are fictional sample content: they carry a visible label on the site, are not indexed and have no Person schema. Replace them with real people, or hide them all.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button id="xnew">Add person</button><button class="sec" id="xhide">Hide all demo profiles</button><button class="sec" id="xshow">Show all demo profiles</button></div></div>
    <div class="card table-wrap"><table><tr><th>Photo</th><th>Name</th><th>Designation</th><th>Department</th><th>Status</th><th></th></tr>${rows.map((m) => `<tr><td>${m.photo_url ? `<img src="${esc(m.photo_url)}" style="height:36px;width:36px;object-fit:cover;border-radius:50%">` : ''}</td><td>${esc(m.name)}${m.is_demo ? ' <small style="color:#92400e">(Demo)</small>' : ''}${m.featured ? ' <small>featured</small>' : ''}</td><td>${esc(m.title)}</td><td>${esc(m.department || '')}</td><td>${m.published ? 'Published' : 'Hidden'}</td><td><button class="sec xedit" data-id="${m.id}">Edit</button> <a href="/api/admin/team/${m.id}/preview" target="_blank">Preview</a></td></tr>`).join('')}</table></div>`;
  };
  V.teamx.bind = async () => {
    const deps = await api('/team-departments');
    q('#xnew').onclick = () => teamForm(null, deps);
    const demo = async (p) => { try { const r = await api('/team-demo', { method: 'POST', body: { published: p } }); alert(`${r.updated} demo profile(s) updated`); route(); } catch (e) { fail(e); } };
    q('#xhide').onclick = () => demo(false); q('#xshow').onclick = () => demo(true);
    qa('.xedit').forEach((b) => { b.onclick = async () => teamForm(await api(`/team-full/${b.dataset.id}`), deps); });
  };
  function teamForm(m, deps) {
    const nu = !m; m = m || { name: '', title: '', department: '', bio: '', intro: '', published: false, is_founder: false, featured: false, is_demo: false, sort_order: 1000, links: {}, responsibilities: [], skills: [], achievements: [], projects: [], experience: [] };
    const L = m.links || {};
    const o = ov(`<h2>${nu ? 'Add person' : 'Edit ' + esc(m.name)}</h2>${inp('xn', 'Name', m.name)}${inp('xt', 'Designation', m.title)}
      <label>Department</label><input id="xd" list="xdl" value="${esc(m.department || '')}"><datalist id="xdl">${deps.map((d) => `<option value="${esc(d.name)}">`).join('')}</datalist>
      ${ta('xi', 'Short intro (max 600 characters)', m.intro || '', 2)}${ta('xb', 'Biography (max 2000)', m.bio || '', 4)}
      ${ta('xr', 'Responsibilities (one per line)', lines(m.responsibilities))}${ta('xs', 'Skills (one per line)', lines(m.skills))}${ta('xa', 'Achievements (one per line, only real ones)', lines(m.achievements))}
      ${ta('xp', 'Featured projects (one per line: name | description | https://link)', rows3(m.projects, ['name', 'text', 'url']))}${ta('xe', 'Verified experience (one per line: role | organisation | period)', rows3(m.experience, ['role', 'org', 'period']))}
      <div class="row" style="gap:10px;flex-wrap:wrap"><div style="flex:1;min-width:140px">${inp('xo', 'Order (small = first)', m.sort_order, 'type="number"')}</div><div style="flex:1;min-width:140px">${inp('xj', 'Joined on', m.joined_on || '', 'type="date"')}</div></div>
      ${chk('xpub', m.published, 'Published (visible on the website)')}${chk('xf', m.is_founder, 'Founder (shown first)')}${chk('xft', m.featured, 'Featured (home page and leadership)')}${chk('xdemo', m.is_demo, 'Demo profile (fictional, labelled on the site, not indexed)')}
      ${inp('xl1', 'LinkedIn (https://...)', L.linkedin || '')}${inp('xl2', 'X (https://...)', L.x || '')}${inp('xl3', 'GitHub (https://...)', L.github || '')}${inp('xl4', 'Website (https://...)', L.website || '')}${inp('xl5', 'Instagram (https://...)', L.instagram || '')}${inp('xl6', 'Public contact email (optional)', L.email || '')}
      ${inp('xpa', 'Photo alt text', m.photo_alt || '')}${inp('xca', 'Cover alt text', m.cover_alt || '')}
      ${nu ? '<p><small>Save first, then add a photo and a cover image.</small></p>' : `<label>Photo (PNG, JPEG or WEBP, up to 5 MB)</label><div class="row" style="gap:10px;align-items:center;flex-wrap:wrap">${m.photo_url ? `<img src="${esc(m.photo_url)}" style="max-height:80px"> <small>${m.photo_w} x ${m.photo_h}px</small>` : '<small>No photo</small>'}<input type="file" id="xph" accept="image/png,image/jpeg,image/webp" style="max-width:240px"><button class="sec" id="xphup">Upload</button>${m.photo_url ? '<button class="sec" id="xphdel">Remove</button>' : ''}</div>
      <label>Cover image (PNG, JPEG or WEBP, up to 6 MB)</label><div class="row" style="gap:10px;align-items:center;flex-wrap:wrap">${m.cover_url ? `<img src="${esc(m.cover_url)}" style="max-height:60px"> <small>${m.cover_w} x ${m.cover_h}px</small>` : '<small>No cover</small>'}<input type="file" id="xcv" accept="image/png,image/jpeg,image/webp" style="max-width:240px"><button class="sec" id="xcvup">Upload</button>${m.cover_url ? '<button class="sec" id="xcvdel">Remove</button>' : ''}</div>`}
      <div class="row" style="gap:8px;margin-top:12px"><button id="xsave">Save</button><button class="sec" id="xclose">Close</button>${nu ? '' : `<a class="sec" href="/api/admin/team/${m.id}/preview" target="_blank" style="padding:8px 12px">Preview</a><button class="sec" id="xdel" style="margin-left:auto;color:#b91c1c">Delete</button>`}<span id="xmsg"></span></div>`);
    q('#xclose').onclick = () => o.remove();
    q('#xsave').onclick = async () => {
      const body = { name: q('#xn').value, title: q('#xt').value, department: q('#xd').value, intro: q('#xi').value, bio: q('#xb').value, responsibilities: q('#xr').value, skills: q('#xs').value, achievements: q('#xa').value,
        projects: parse3(q('#xp').value, ['name', 'text', 'url']), experience: parse3(q('#xe').value, ['role', 'org', 'period']), sort_order: q('#xo').value, joined_on: q('#xj').value, published: q('#xpub').checked, is_founder: q('#xf').checked, featured: q('#xft').checked, is_demo: q('#xdemo').checked,
        photo_alt: q('#xpa').value, cover_alt: q('#xca').value, public_email: q('#xl6').value, links: { linkedin: q('#xl1').value, x: q('#xl2').value, github: q('#xl3').value, website: q('#xl4').value, instagram: q('#xl5').value, email: q('#xl6').value } };
      try { await api(nu ? '/team-full' : `/team-full/${m.id}`, { method: nu ? 'POST' : 'PUT', body }); o.remove(); route(); } catch (e) { fail(e); }
    };
    if (!nu) {
      const up = (btn, inpId, path) => { q(btn).onclick = async () => { const f = q(inpId).files[0]; if (!f) return alert('Choose an image'); const fd = new FormData(); fd.append('file', f); try { await api(path, { method: 'POST', body: fd }); o.remove(); route(); } catch (e) { fail(e); } }; };
      up('#xphup', '#xph', `/team/${m.id}/photo`); up('#xcvup', '#xcv', `/team/${m.id}/cover`);
      const dl = (btn, path) => { const b = q(btn); if (b) b.onclick = async () => { try { await api(path, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } }; };
      dl('#xphdel', `/team/${m.id}/photo`); dl('#xcvdel', `/team/${m.id}/cover`);
      q('#xdel').onclick = async () => { if (!confirm(`Delete ${m.name} and their page?`)) return; try { await api(`/team/${m.id}`, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } };
    }
  }

  // ================= Departments =================
  V.depts = async () => { const d = await api('/team-departments'); return `<h1>Departments</h1><div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><input id="dn" placeholder="New department name" style="max-width:280px"><button id="dadd">Add</button></div></div>
    <div class="card table-wrap"><table><tr><th>Name</th><th>Members</th><th>Order</th><th></th></tr>${d.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.members}</td><td>${x.sort_order}</td><td><button class="sec dren" data-id="${x.id}" data-n="${esc(x.name)}" data-o="${x.sort_order}">Rename</button> <button class="sec ddel" data-id="${x.id}" style="color:#b91c1c">Delete</button></td></tr>`).join('')}</table></div>`; };
  V.depts.bind = () => {
    q('#dadd').onclick = async () => { try { await api('/team-departments', { method: 'POST', body: { name: q('#dn').value } }); route(); } catch (e) { fail(e); } };
    qa('.dren').forEach((b) => { b.onclick = async () => { const n = prompt('Department name', b.dataset.n); if (!n) return; const so = prompt('Order (small = first)', b.dataset.o); try { await api(`/team-departments/${b.dataset.id}`, { method: 'PUT', body: { name: n, sort_order: so } }); route(); } catch (e) { fail(e); } }; });
    qa('.ddel').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this department? People keep their department text.')) return; try { await api(`/team-departments/${b.dataset.id}`, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  // ================= Company pages =================
  V.cpages = async () => { const d = await api('/company-pages'); return `<h1>Company Pages</h1><div class="card"><p>Edit the text of the company pages. Use <code>## Heading</code> for headings, <code>- item</code> for lists and blank lines between paragraphs. Do not publish claims you cannot prove.</p></div>
    <div class="card table-wrap"><table><tr><th>Page</th><th>Title</th><th>Status</th><th>Updated</th><th></th></tr>${d.map((p) => `<tr><td><a href="/${p.slug === 'leadership' ? 'leadership' : p.slug}" target="_blank">/${esc(p.slug)}</a></td><td>${esc(p.title)}</td><td>${p.published ? 'Published' : 'Hidden'}</td><td>${when(p.updated_at)}</td><td><button class="sec cedit" data-s="${esc(p.slug)}">Edit</button></td></tr>`).join('')}</table></div>`; };
  V.cpages.bind = () => qa('.cedit').forEach((b) => { b.onclick = async () => {
    const p = await api(`/company-pages/${b.dataset.s}`);
    const o = ov(`<h2>Edit /${esc(p.slug)}</h2>${inp('cpt', 'Title', p.title)}${inp('cpm', 'Meta description (max 170)', p.meta_description || '')}${ta('cpb', 'Body', p.body, 14)}${chk('cpp', p.published, 'Published')}<div class="row" style="gap:8px;margin-top:12px"><button id="cps">Save</button><button class="sec" id="cpc">Close</button><button class="sec" id="cpr" style="margin-left:auto">Reset to default text</button></div>`);
    q('#cpc').onclick = () => o.remove();
    q('#cps').onclick = async () => { try { await api(`/company-pages/${p.slug}`, { method: 'PUT', body: { title: q('#cpt').value, meta_description: q('#cpm').value, body: q('#cpb').value, published: q('#cpp').checked } }); o.remove(); route(); } catch (e) { fail(e); } };
    q('#cpr').onclick = async () => { if (!confirm('Replace this page with the default text?')) return; try { await api(`/company-pages/${p.slug}/reset`, { method: 'POST', body: {} }); o.remove(); route(); } catch (e) { fail(e); } };
  }; });

  // ================= Testimonials =================
  V.testi = async () => { const d = await api('/testimonials'); return `<h1>Testimonials</h1><div class="card"><p>The home page shows a testimonials section only when at least one is published. Add only real quotes you have permission to publish.</p>
    ${inp('tsn', 'Name', '')}${inp('tsr', 'Role or city (optional)', '')}${ta('tsq', 'Quote', '', 3)}${chk('tsperm', false, 'This is a real testimonial and I have permission to publish it')}${chk('tspub', true, 'Publish now')}<button id="tsadd" style="margin-top:8px">Add</button></div>
    <div class="card table-wrap"><table><tr><th>Name</th><th>Quote</th><th>Status</th><th></th></tr>${d.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.quote)}</td><td>${t.published ? 'Published' : 'Hidden'}</td><td><button class="sec tstog" data-id="${t.id}" data-p="${t.published ? 0 : 1}">${t.published ? 'Hide' : 'Publish'}</button> <button class="sec tsdel" data-id="${t.id}" style="color:#b91c1c">Delete</button></td></tr>`).join('')}</table></div>`; };
  V.testi.bind = () => {
    q('#tsadd').onclick = async () => { try { await api('/testimonials', { method: 'POST', body: { name: q('#tsn').value, role: q('#tsr').value, quote: q('#tsq').value, permission: q('#tsperm').checked, published: q('#tspub').checked } }); route(); } catch (e) { fail(e); } };
    qa('.tstog').forEach((b) => { b.onclick = async () => { try { await api(`/testimonials/${b.dataset.id}`, { method: 'PUT', body: { published: b.dataset.p === '1' } }); route(); } catch (e) { fail(e); } }; });
    qa('.tsdel').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this testimonial?')) return; try { await api(`/testimonials/${b.dataset.id}`, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  // ================= Blog =================
  const toLocal = (d) => { if (!d) return ''; const x = new Date(d); const p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
  V.blogx = async () => {
    const d = await api('/blog-posts');
    return `<h1>Blog Posts</h1><div class="card"><div class="row" style="gap:8px;flex-wrap:wrap"><button id="bnew">New post</button><a href="/blog" target="_blank" class="sec" style="padding:8px 12px">Open blog</a></div><p><small>Status: <b>Draft</b> is private. <b>Published</b> with a future date is <b>Scheduled</b> and appears automatically at that time.</small></p></div>
    <div class="card table-wrap"><table><tr><th>Title</th><th>Category</th><th>Status</th><th>Date</th><th></th></tr>${d.posts.map((p) => `<tr><td>${esc(p.title)}${p.featured ? ' <small>featured</small>' : ''}</td><td>${esc(p.cat_name || '')}</td><td>${p.status === 'draft' ? 'Draft' : p.scheduled ? 'Scheduled' : 'Published'}</td><td>${p.published_at ? when(p.published_at) : ''}</td><td><button class="sec bedit" data-id="${p.id}">Edit</button> <a href="/api/admin/blog-posts/${p.id}/preview" target="_blank">Preview</a></td></tr>`).join('') || '<tr><td colspan="5">No posts yet.</td></tr>'}</table></div>
    <div class="card"><h2>Categories</h2><div class="row" style="gap:8px;flex-wrap:wrap"><input id="bcn" placeholder="New category" style="max-width:220px"><button id="bcadd">Add</button></div><div class="table-wrap"><table>${d.categories.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.posts} live posts</td><td><button class="sec bcren" data-id="${c.id}" data-n="${esc(c.name)}">Rename</button> <button class="sec bcdel" data-id="${c.id}" style="color:#b91c1c">Delete</button></td></tr>`).join('')}</table></div></div>`;
  };
  V.blogx.bind = async () => {
    const d = await api('/blog-posts');
    q('#bnew').onclick = () => blogForm(null, d.categories);
    qa('.bedit').forEach((b) => { b.onclick = async () => blogForm(await api(`/blog-posts/${b.dataset.id}`), d.categories); });
    q('#bcadd').onclick = async () => { try { await api('/blog-categories', { method: 'POST', body: { name: q('#bcn').value } }); route(); } catch (e) { fail(e); } };
    qa('.bcren').forEach((b) => { b.onclick = async () => { const n = prompt('Category name', b.dataset.n); if (!n) return; try { await api(`/blog-categories/${b.dataset.id}`, { method: 'PUT', body: { name: n } }); route(); } catch (e) { fail(e); } }; });
    qa('.bcdel').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this category? Posts stay, without a category.')) return; try { await api(`/blog-categories/${b.dataset.id}`, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };
  function blogForm(p, cats) {
    const nu = !p; p = p || { title: '', slug: '', excerpt: '', body: '', status: 'draft', tags: [], featured: false, meta_title: '', meta_description: '', keywords: '', canonical_url: '', cover_alt: '' };
    const o = ov(`<h2>${nu ? 'New post' : 'Edit post'}</h2>${inp('bt', 'Title', p.title)}${inp('bs', 'Slug (address, letters and dashes)', p.slug)}${inp('be', 'Excerpt (max 400)', p.excerpt || '')}${ta('bb', 'Body (## Heading, - list item, blank line between paragraphs)', p.body, 14)}
      <label>Category</label><select id="bc"><option value="">None</option>${cats.map((c) => `<option value="${c.id}" ${p.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>${inp('bg', 'Tags (comma separated)', (p.tags || []).join(', '))}
      <label>Status</label><select id="bst"><option value="draft" ${p.status === 'draft' ? 'selected' : ''}>Draft</option><option value="published" ${p.status === 'published' ? 'selected' : ''}>Published</option></select>${inp('bpa', 'Publish date and time (leave empty for now; a future time schedules the post)', toLocal(p.published_at), 'type="datetime-local"')}${chk('bf', p.featured, 'Featured (shown first)')}
      <h3>SEO</h3>${inp('bmt', 'SEO title (max 70)', p.meta_title || '')}${inp('bmd', 'Meta description (max 170)', p.meta_description || '')}${inp('bk', 'Keywords', p.keywords || '')}${inp('bcu', 'Canonical URL (optional, https://...)', p.canonical_url || '')}
      <label>Featured image (PNG, JPEG or WEBP, up to 5 MB)</label>${p.cover_url ? `<img src="${esc(p.cover_url)}" style="max-height:80px;display:block">` : ''}<input type="file" id="bcv" accept="image/png,image/jpeg,image/webp">${inp('bca', 'Image alt text', p.cover_alt || '')}
      <div class="row" style="gap:8px;margin-top:12px"><button id="bsave">Save</button><button class="sec" id="bclose">Close</button>${nu ? '' : `<a class="sec" href="/api/admin/blog-posts/${p.id}/preview" target="_blank" style="padding:8px 12px">Preview</a><button class="sec" id="bdel" style="margin-left:auto;color:#b91c1c">Delete</button>`}</div>`);
    q('#bclose').onclick = () => o.remove();
    q('#bsave').onclick = async () => {
      const fd = new FormData(); const f = (k, v) => fd.append(k, v);
      f('title', q('#bt').value); f('slug', q('#bs').value); f('excerpt', q('#be').value); f('body', q('#bb').value); f('category_id', q('#bc').value); f('tags', q('#bg').value); f('status', q('#bst').value);
      const pa = q('#bpa').value; if (pa) f('published_at', new Date(pa).toISOString()); f('featured', q('#bf').checked); f('meta_title', q('#bmt').value); f('meta_description', q('#bmd').value); f('keywords', q('#bk').value); f('canonical_url', q('#bcu').value); f('cover_alt', q('#bca').value);
      const file = q('#bcv').files[0]; if (file) fd.append('cover', file);
      try { await api(nu ? '/blog-posts' : `/blog-posts/${p.id}`, { method: nu ? 'POST' : 'PUT', body: fd }); o.remove(); route(); } catch (e) { fail(e); }
    };
    if (!nu) q('#bdel').onclick = async () => { if (!confirm('Delete this post?')) return; try { await api(`/blog-posts/${p.id}`, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } };
  }

  // ================= SEO manager =================
  V.seomgr = async () => {
    const d = await api('/seo/pages');
    return `<h1>SEO Manager</h1><div class="card"><p>Sitemap: <a href="/sitemap.xml" target="_blank">${esc(d.site)}/sitemap.xml</a> (built automatically from published pages, posts and profiles). Robots: <a href="/robots.txt" target="_blank">${esc(d.site)}/robots.txt</a>.</p>
    <p><small>For Google Search Console: add the property, then submit the sitemap URL above and use URL inspection on important pages. This panel cannot tell what Google has indexed; "Indexable" below means the page allows indexing and is in the sitemap.</small></p></div>
    <div class="card table-wrap"><table><tr><th>Page</th><th>Override</th><th>In sitemap</th><th>Indexable</th><th></th></tr>${d.pages.map((p) => `<tr><td><a href="${esc(p.path)}" target="_blank">${esc(p.name)}</a><br><small>${esc(p.path)}</small></td><td>${p.override ? esc(p.override.title || p.override.description || 'custom') : '<small>default</small>'}</td><td>${p.in_sitemap ? 'Yes' : 'No'}</td><td>${p.indexable ? 'Yes' : 'No (noindex)'}</td><td><button class="sec sedit" data-p="${esc(p.path)}">Edit</button></td></tr>`).join('')}</table></div>
    <div class="card"><p><small>Blog posts have their own SEO fields in Blog Posts. Home page defaults: ${esc(d.home_defaults.title)}</small></p></div>`;
  };
  V.seomgr.bind = async () => {
    const d = await api('/seo/pages');
    qa('.sedit').forEach((b) => { b.onclick = () => {
      const p = d.pages.find((x) => x.path === b.dataset.p); const s = p.override || {};
      const o = ov(`<h2>SEO for ${esc(p.path)}</h2><p><small>Leave a field empty to keep the built-in text.</small></p>${inp('sot', 'Title', s.title || '')}${ta('sod', 'Description', s.description || '', 2)}${inp('sok', 'Keywords', s.keywords || '')}${inp('soc', 'Canonical URL (https://...)', s.canonical || '')}${inp('sor', 'Robots (for example: noindex, follow)', s.robots || '')}${inp('soi', 'Open Graph image (https:// or /path)', s.og_image || '')}${inp('sotw', 'Twitter image (https:// or /path)', s.twitter_image || '')}
        <div class="row" style="gap:8px;margin-top:12px"><button id="sosave">Save</button><button class="sec" id="soclose">Close</button><button class="sec" id="soreset" style="margin-left:auto">Remove override</button></div>`);
      q('#soclose').onclick = () => o.remove();
      q('#sosave').onclick = async () => { try { await api('/seo/page', { method: 'PUT', body: { path: p.path, title: q('#sot').value, description: q('#sod').value, keywords: q('#sok').value, canonical: q('#soc').value, robots: q('#sor').value, og_image: q('#soi').value, twitter_image: q('#sotw').value } }); o.remove(); route(); } catch (e) { fail(e); } };
      q('#soreset').onclick = async () => { try { await api(`/seo/page?path=${encodeURIComponent(p.path)}`, { method: 'DELETE' }); o.remove(); route(); } catch (e) { fail(e); } };
    }; });
  };

  // ================= Redirects =================
  V.redir = async () => { const d = await api('/seo/redirects'); return `<h1>Redirects</h1><div class="card"><p>Send an old address to a new one. 301 is permanent (search engines move to the new address), 302 is temporary.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><input id="rf" placeholder="/old-address" style="max-width:240px"><input id="rt" placeholder="/new-address or https://..." style="max-width:300px"><select id="rc" style="max-width:100px"><option>301</option><option>302</option></select><button id="radd">Add</button></div></div>
    <div class="card table-wrap"><table><tr><th>From</th><th>To</th><th>Code</th><th>Hits</th><th>Active</th><th></th></tr>${d.map((r) => `<tr><td>${esc(r.from_path)}</td><td>${esc(r.to_path)}</td><td>${r.code}</td><td>${r.hits}</td><td>${r.active ? 'Yes' : 'No'}</td><td><button class="sec rtog" data-id="${r.id}" data-a="${r.active ? 0 : 1}">${r.active ? 'Disable' : 'Enable'}</button> <button class="sec rdel" data-id="${r.id}" style="color:#b91c1c">Delete</button></td></tr>`).join('') || '<tr><td colspan="6">No redirects.</td></tr>'}</table></div>`; };
  V.redir.bind = () => {
    q('#radd').onclick = async () => { try { await api('/seo/redirects', { method: 'POST', body: { from_path: q('#rf').value, to_path: q('#rt').value, code: Number(q('#rc').value) } }); route(); } catch (e) { fail(e); } };
    qa('.rtog').forEach((b) => { b.onclick = async () => { try { await api(`/seo/redirects/${b.dataset.id}`, { method: 'PUT', body: { active: b.dataset.a === '1' } }); route(); } catch (e) { fail(e); } }; });
    qa('.rdel').forEach((b) => { b.onclick = async () => { if (!confirm('Delete this redirect?')) return; try { await api(`/seo/redirects/${b.dataset.id}`, { method: 'DELETE' }); route(); } catch (e) { fail(e); } }; });
  };

  // ================= SEO audit =================
  V.seoaudit = async () => { const d = await api('/seo/audits'); return `<h1>SEO Audit</h1><div class="card"><p>The audit opens your own public pages the way a crawler would and checks titles, descriptions, headings, canonicals, images, links, structured data and the sitemap. It takes up to a minute.</p><button id="aurun">Run audit now</button> <span id="aumsg"></span></div>
    <div class="card table-wrap"><table><tr><th>Run</th><th>Pages</th><th>Issues</th><th></th></tr>${d.map((a) => `<tr><td>${when(a.run_at)}</td><td>${a.pages}</td><td>${a.issue_count}</td><td><button class="sec auv" data-id="${a.id}">View</button></td></tr>`).join('') || '<tr><td colspan="4">No audits yet.</td></tr>'}</table></div><div id="auout"></div>`; };
  V.seoaudit.bind = () => {
    const show = async (id) => {
      const a = await api(`/seo/audits/${id}`); const by = {}; (a.issues || []).forEach((i) => { (by[i.type] = by[i.type] || []).push(i); });
      q('#auout').innerHTML = `<div class="card"><h2>Audit of ${when(a.run_at)}: ${a.issue_count} issue(s) on ${a.pages} pages</h2>${Object.keys(by).length ? Object.entries(by).map(([t, l]) => `<h3>${esc(t.replace(/_/g, ' '))} (${l.length})</h3><div class="table-wrap"><table>${l.slice(0, 60).map((i) => `<tr><td>${i.severity === 'error' ? 'Error' : 'Warning'}</td><td><a href="${esc(i.path)}" target="_blank">${esc(i.path)}</a></td><td>${esc(i.detail)}</td></tr>`).join('')}</table></div>`).join('') : '<p>No issues found.</p>'}</div>`;
    };
    q('#aurun').onclick = async () => { q('#aumsg').textContent = 'Running...'; q('#aurun').disabled = true; try { const r = await api('/seo/audit', { method: 'POST', body: {} }); q('#aumsg').textContent = `Done: ${r.issue_count} issue(s)`; route(); } catch (e) { q('#aumsg').textContent = ''; q('#aurun').disabled = false; fail(e); } };
    qa('.auv').forEach((b) => { b.onclick = () => show(b.dataset.id); });
  };

  // ================= Social and contact =================
  V.social = async () => { const d = await api('/seo/social'); const L = d.links || {}; return `<h1>Social and Contact</h1><div class="card"><p>These appear in the website footer and in the Organization data for search engines. Enter only official accounts you control, with a full https:// address.</p>
    ${['linkedin', 'x', 'instagram', 'facebook', 'youtube', 'github', 'telegram'].map((k) => inp('so_' + k, k[0].toUpperCase() + k.slice(1), L[k] || '')).join('')}<p><small>Official contact email shown in the footer: ${d.email ? esc(d.email) : 'not set (set the SUPPORT_EMAIL environment variable on Render)'}</small></p><button id="sosv">Save</button></div>`; };
  V.social.bind = () => { q('#sosv').onclick = async () => { const links = {}; ['linkedin', 'x', 'instagram', 'facebook', 'youtube', 'github', 'telegram'].forEach((k) => { links[k] = q('#so_' + k).value; }); try { await api('/seo/social', { method: 'PUT', body: { links } }); alert('Saved'); route(); } catch (e) { fail(e); } }; };
})();
