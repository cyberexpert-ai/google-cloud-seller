'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/v22.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const d = process.env.STORE_DB_TEST === '1' ? test : test.skip;

d('team CMS, blog, company pages, SEO manager, redirects, sitemap and robots', async () => {
  const express = require('express'); const db = require('../backend/db'); const config = require('../config'); config.websiteUrl = 'https://example.test';
  await require('../backend/services/team').seed(); await db.setSetting('team_profiles_22', false); await require('../backend/services/team').seedProfiles(); /* re-run: other tests share this database */ await require('../backend/services/blog').seedPosts(); await require('../backend/services/company').ensure(); await require('../backend/services/legalPages').ensureLegalPages();
  const app = express(); app.use(express.json());
  app.use((req, _r, n) => { if (req.headers['x-admin']) req.admin = { id: null, permissions: ['*'] }; n(); });
  app.use(require('../backend/routes/seoRoutes')); app.use('/api/admin', require('../backend/routes/admin8'));
  app.use(require('../backend/routes/pages3')); app.use(require('../backend/routes/pages2')); app.use(require('../backend/routes/pages'));
  app.use(require('../backend/routes/seoRoutes').notFound);
  app.use((e, _q, r, _n) => { if (!e.status) console.error('ERR', e.stack); r.status(e.status || 500).json({ error: e.message }); });
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (m, p, b, admin = true) => { const r = await fetch(base + p, { method: m, redirect: 'manual', headers: { 'content-type': 'application/json', ...(admin ? { 'x-admin': '1' } : {}) }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* html */ } return { s: r.status, j, t, h: r.headers }; };
  const suf = Date.now();
  try {
    const slugs = require('../database/seed/team22.json').filter((r) => !r.founder).map((r) => r.slug); // other tests share this database: restore the seeded state
    await db.query('UPDATE team_members SET is_demo=true, published=true WHERE slug = ANY($1)', [slugs]);
    // permissions
    assert.strictEqual((await call('GET', '/api/admin/blog-posts', null, false)).s, 401);
    // robots + sitemap
    const rb = await call('GET', '/robots.txt'); assert.strictEqual(rb.t, 'User-agent: *\nAllow: /\n\nSitemap: https://example.test/sitemap.xml\n');
    const sm = (await call('GET', '/sitemap.xml')).t; for (const p of ['/', '/how-it-works', '/pricing', '/features', '/telegram-bots', '/security', '/faq', '/contact', '/gift-cards', '/about', '/team', '/blog']) assert.ok(sm.includes(`<loc>https://example.test${p === '/' ? '/' : p}</loc>`), p);
    assert.ok(!/superadmin|\/api\/|\/app[/<]/.test(sm)); assert.ok(sm.includes('<lastmod>') && sm.includes('<changefreq>') && sm.includes('<priority>'));
    // admin and app are noindex by header
    assert.match(String((await call('GET', '/api/admin/blog-posts', null, false)).h.get('x-robots-tag')), /noindex/);
    // blog CRUD + draft/scheduled invisibility
    const cat = (await call('POST', '/api/admin/blog-categories', { name: `Cat ${suf}` })).j; assert.ok(cat.id);
    const mk = async (o) => { const r = await call('POST', '/api/admin/blog-posts', { title: 'Post ' + o.k + suf, body: '## Hi\nbody text', category_id: cat.id, tags: 'a, b', ...o }); assert.strictEqual(r.s, 201, r.t); return r.j.id; };
    const draft = await mk({ k: 'draft', status: 'draft' });
    const sched = await mk({ k: 'sched', status: 'published', published_at: new Date(Date.now() + 864e5).toISOString() });
    const live = await mk({ k: 'live', status: 'published', canonical_url: 'https://example.test/custom' });
    assert.strictEqual((await call('GET', `/blog/post-draft${suf}`)).s, 404); assert.strictEqual((await call('GET', `/blog/post-sched${suf}`)).s, 404);
    const lp = await call('GET', `/blog/post-live${suf}`); assert.strictEqual(lp.s, 200);
    assert.ok(lp.t.includes('<link rel="canonical" href="https://example.test/custom">')); assert.ok(lp.t.includes('"@type":"Article"')); assert.ok(!/\{\{/.test(lp.t));
    const smx = (await call('GET', '/sitemap.xml')).t; assert.ok(smx.includes(`post-live${suf}`)); assert.ok(!smx.includes(`post-draft${suf}`) && !smx.includes(`post-sched${suf}`));
    assert.strictEqual((await call('GET', `/blog/category/cat-${suf}`)).s, 200);
    assert.strictEqual((await call('GET', `/api/admin/blog-posts/${draft}/preview`)).s, 200);
    assert.strictEqual((await call('POST', '/api/admin/blog-posts', { title: 'Post live' + suf, slug: `post-live${suf}`, body: 'x' })).s, 409);
    assert.strictEqual((await call('POST', '/api/admin/blog-posts', { title: 'x', body: 'x', canonical_url: 'http://bad' })).s, 400);
    assert.strictEqual((await call('PUT', `/api/admin/blog-posts/${draft}`, { title: 'Post draft' + suf, status: 'published', body: 'now live' })).s, 200);
    assert.strictEqual((await call('GET', `/blog/post-draft${suf}`)).s, 200);
    for (const i of [draft, sched, live]) assert.strictEqual((await call('DELETE', `/api/admin/blog-posts/${i}`)).s, 200);
    assert.strictEqual((await call('GET', `/blog/post-live${suf}`)).s, 404);
    // team: demo labelled, noindex, no Person; founder real
    const dm = await call('GET', '/team/ritika-agarwal'); assert.ok(!/Demo profile|demo content/i.test(dm.t)); assert.match(dm.t, /noindex/); assert.ok(!dm.t.includes('"@type":"Person"'));
    const fo = await call('GET', '/team/founder'); assert.strictEqual(fo.s, 200); assert.ok(fo.t.includes('"@type":"Person"')); assert.ok(fo.t.includes('rel="canonical" href="https://example.test/team/tanay-sardar"'));
    assert.ok(!sm.includes('/team/ritika-agarwal')); assert.ok(sm.includes('/team/tanay-sardar'));
    assert.strictEqual((await call('GET', '/team/management')).s, 200); assert.strictEqual((await call('GET', '/team/no-such-person')).s, 404);
    const list = (await call('GET', '/team')).t; assert.ok((list.match(/class="s-card s-person/g) || []).length >= 20);
    // team CRUD
    const t = await call('POST', '/api/admin/team-full', { name: `Real Person ${suf}`, title: 'Tester', department: 'Engineering', published: true, skills: 'a\nb', projects: [{ name: 'P', text: 't', url: 'https://x.test' }], experience: [{ role: 'r', org: 'o', period: 'p' }], links: { github: 'https://github.com/x' }, intro: 'hi' });
    assert.strictEqual(t.s, 201, t.t); assert.deepStrictEqual(t.j.skills, ['a', 'b']); assert.strictEqual(t.j.is_demo, false);
    const pg = await call('GET', `/team/${t.j.slug}`); assert.strictEqual(pg.s, 200); assert.ok(pg.t.includes('"@type":"Person"')); assert.ok(!pg.t.includes('<script>'));
    assert.strictEqual((await call('PUT', `/api/admin/team-full/${t.j.id}`, { name: `Real Person ${suf}`, title: 'Tester', published: false })).s, 200);
    assert.strictEqual((await call('GET', `/team/${t.j.slug}`)).s, 404);
    assert.strictEqual((await call('POST', '/api/admin/team-demo', { published: false })).j.updated >= 19, true); assert.strictEqual((await call('GET', '/team/ritika-agarwal')).s, 404);
    await call('POST', '/api/admin/team-demo', { published: true });
    // departments
    const dep = await call('POST', '/api/admin/team-departments', { name: `Dept ${suf}` }); assert.strictEqual(dep.s, 201); assert.strictEqual((await call('POST', '/api/admin/team-departments', { name: `Dept ${suf}` })).s, 409);
    assert.strictEqual((await call('DELETE', `/api/admin/team-departments/${dep.j.id}`)).s, 200);
    // company page edit
    assert.strictEqual((await call('PUT', '/api/admin/company-pages/careers', { title: 'Careers', body: '## Open roles\nNone right now but <script>alert(1)</script>', published: true })).s, 200);
    const cp = (await call('GET', '/careers')).t; assert.ok(cp.includes('Open roles')); assert.ok(!cp.includes('<script>alert'));
    await call('POST', '/api/admin/company-pages/careers/reset', {});
    // SEO override
    assert.strictEqual((await call('PUT', '/api/admin/seo/page', { path: '/faq', title: `Custom FAQ ${suf}`, robots: 'noindex, follow' })).s, 200);
    const fq = (await call('GET', '/faq')).t; assert.ok(fq.includes(`<title>Custom FAQ ${suf}</title>`)); assert.ok(fq.includes('content="noindex, follow"'));
    assert.ok(!(await call('GET', '/sitemap.xml')).t.includes('example.test/faq<'));
    assert.strictEqual((await call('PUT', '/api/admin/seo/page', { path: '/faq', canonical: 'http://x' })).s, 400); assert.strictEqual((await call('PUT', '/api/admin/seo/page', { path: '/faq', robots: '<script>' })).s, 400);
    await call('DELETE', '/api/admin/seo/page?path=%2Ffaq'); assert.ok(!(await call('GET', '/faq')).t.includes('Custom FAQ'));
    // redirects
    assert.strictEqual((await call('POST', '/api/admin/seo/redirects', { from_path: '/superadmin/x', to_path: '/' })).s, 400);
    const rd = await call('POST', '/api/admin/seo/redirects', { from_path: `/old-${suf}`, to_path: '/about', code: 301 }); assert.strictEqual(rd.s, 201);
    const rr = await call('GET', `/old-${suf}`); assert.strictEqual(rr.s, 301); assert.strictEqual(rr.h.get('location'), '/about');
    assert.strictEqual((await call('POST', '/api/admin/seo/redirects', { from_path: `/old-${suf}`, to_path: '/about' })).s, 409);
    await call('DELETE', `/api/admin/seo/redirects/${rd.j.id}`); assert.strictEqual((await call('GET', `/old-${suf}`)).s, 404);
    // testimonials need permission flag and show only when published
    assert.strictEqual((await call('POST', '/api/admin/testimonials', { name: 'A B', quote: 'Great service really' })).s, 400);
    assert.ok(!(await call('GET', '/')).t.includes('What sellers say'));
    const ts = await call('POST', '/api/admin/testimonials', { name: 'A B', quote: 'Great service really', permission: true, published: true }); assert.strictEqual(ts.s, 201);
    require('../backend/services/homeBlocks').invalidate(); assert.ok((await call('GET', '/')).t.includes('What sellers say'));
    await call('DELETE', `/api/admin/testimonials/${ts.j.id}`);
    // home page: no raw placeholders, one H1, required meta
    const home = (await call('GET', '/')).t; assert.ok(!/\{\{[A-Z_]+\}\}/.test(home)); assert.strictEqual((home.match(/<h1/g) || []).length, 1);
    for (const m of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'og:site_name', 'og:locale', 'twitter:card', 'name="robots"', 'rel="canonical"', 'theme-color', 'application/ld+json']) assert.ok(home.includes(m), m);
    // 2.3: shared header CSS on every marketing page, original hero line kept, footer links, no demo wording
    for (const pth of ['/how-it-works', '/pricing', '/features', '/security', '/faq', '/contact', '/telegram-bots']) assert.ok((await call('GET', pth)).t.includes('/css/nav23.css'), pth);
    assert.ok(home.includes('into real, withdrawable earnings') && home.includes('/winners') && home.includes('/legal/cookies'));
    assert.ok(!/Demo profile|demo content/i.test(home + list));
    // social links in footer only when https
    assert.strictEqual((await call('PUT', '/api/admin/seo/social', { links: { x: 'javascript:alert(1)' } })).s, 400);
    // audit
    process.env.SEO_AUDIT_ORIGIN = base; const au = await call('POST', '/api/admin/seo/audit', {}); assert.strictEqual(au.s, 200); assert.ok(au.j.pages > 50);
    assert.ok(!Object.keys(au.j.summary).some((k) => ['invalid_jsonld', 'raw_placeholder', 'missing_h1', 'missing_canonical', 'broken_link', 'missing_alt', 'sitemap', 'robots'].includes(k)), JSON.stringify(au.j.summary));
  } finally { srv.close(); await db.pool.end().catch(() => {}); }
});
