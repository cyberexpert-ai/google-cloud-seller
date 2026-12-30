'use strict';
// Admin routes, release 2.2: team CMS (full profile, cover, departments), blog CMS, company pages, SEO manager, redirects, audits, testimonials.
const router = require('express').Router();
const multer = require('multer');
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const media = require('../services/media');
const team = require('../services/team');
const blog = require('../services/blog');
const company = require('../services/company');
const seo = require('../services/seo');
const seoAudit = require('../services/seoAudit');
const brand = require('../services/brand');
const { AppError } = require('../services/wallet');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const disk = multer({ storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, media.tmpDir()), filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`) }), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const id = (req) => parseInt(req.params.id, 10);
const uuid = (req) => { if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new AppError('Bad id', 400); return req.params.id; };
const pageShell = async (inner, title) => { const b = await brand.get(); return require('../services/siteShell').pageSeo({ b, title, desc: title, path: '/preview', robots: 'noindex, nofollow', wide: true, inner }); };

// ---- team: full profile ----
router.get('/team-full/:id', requireAdmin('read'), wrap(async (req, res) => {
  const r = (await db.query('SELECT slug FROM team_members WHERE id=$1', [id(req)])).rows[0]; if (!r) return res.status(404).json({ error: 'Not found' });
  res.json(await team.get(r.slug, false));
}));
router.post('/team-full', requireAdmin('*'), wrap(async (req, res) => {
  const m = await team.save(null, req.body || {}); const full = await team.saveExtra(m.id, req.body || {}); await audit(req, 'team_create', 'team', m.id, { name: m.name }); res.status(201).json(full);
}));
router.put('/team-full/:id', requireAdmin('*'), wrap(async (req, res) => {
  const m = await team.save(id(req), req.body || {}); const full = await team.saveExtra(m.id, req.body || {}); await audit(req, 'team_update', 'team', m.id, { name: m.name }); res.json(full);
}));
router.post('/team/:id/cover', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => { if (!req.file) return res.status(400).json({ error: 'Choose an image' }); const r = await team.setCover(id(req), req.file); await audit(req, 'team_cover', 'team', req.params.id); res.json(r); }));
router.delete('/team/:id/cover', requireAdmin('*'), wrap(async (req, res) => { await team.clearCover(id(req)); res.json({ ok: true }); }));
router.post('/team-demo', requireAdmin('*'), wrap(async (req, res) => { const n = await team.bulkDemo((req.body || {}).published); await audit(req, 'team_demo_toggle', 'team', null, { n, published: !!(req.body || {}).published }); res.json({ updated: n }); }));
router.get('/team/:id/preview', requireAdmin('read'), wrap(async (req, res) => {
  const r = (await db.query('SELECT slug FROM team_members WHERE id=$1', [id(req)])).rows[0]; if (!r) return res.status(404).send('Not found');
  const b = await brand.get(); const m = await team.get(r.slug, false);
  res.set('Cache-Control', 'no-store').type('html').send(await pageShell(`<p class="s-note"><b>Preview.</b> ${m.published ? 'This profile is published.' : 'This profile is not published yet.'}</p>${require('./pages3').profileHtml(m, b, [])}`, `Preview: ${m.name}`));
}));
router.get('/team-departments', requireAdmin('read'), wrap(async (_req, res) => res.json(await team.departmentsList())));
router.post('/team-departments', requireAdmin('*'), wrap(async (req, res) => { const r = await team.saveDepartment(null, req.body || {}); await audit(req, 'dept_create', 'team', r.id, {}); res.status(201).json(r); }));
router.put('/team-departments/:id', requireAdmin('*'), wrap(async (req, res) => res.json(await team.saveDepartment(id(req), req.body || {}))));
router.delete('/team-departments/:id', requireAdmin('*'), wrap(async (req, res) => { await team.removeDepartment(id(req)); res.json({ ok: true }); }));

// ---- blog ----
router.get('/blog-posts', requireAdmin('read'), wrap(async (_req, res) => res.json({ posts: await blog.adminList(), categories: await blog.categories() })));
router.get('/blog-posts/:id', requireAdmin('read'), wrap(async (req, res) => { const p = await blog.getAny(uuid(req)); if (!p) return res.status(404).json({ error: 'Not found' }); res.json(p); }));
router.post('/blog-posts', requireAdmin('listings'), disk.single('cover'), wrap(async (req, res) => { const pid = await blog.save(null, req.body || {}, req.file); await audit(req, 'blog_create', 'cms', pid, {}); res.status(201).json({ id: pid }); }));
router.put('/blog-posts/:id', requireAdmin('listings'), disk.single('cover'), wrap(async (req, res) => { const pid = await blog.save(uuid(req), req.body || {}, req.file); await audit(req, 'blog_update', 'cms', pid, {}); res.json({ id: pid }); }));
router.delete('/blog-posts/:id', requireAdmin('listings'), wrap(async (req, res) => { await blog.remove(uuid(req)); await audit(req, 'blog_delete', 'cms', req.params.id, {}); res.json({ ok: true }); }));
router.get('/blog-posts/:id/preview', requireAdmin('read'), wrap(async (req, res) => {
  const p = await blog.getAny(uuid(req)); if (!p) return res.status(404).send('Not found'); const b = await brand.get();
  res.set('Cache-Control', 'no-store').type('html').send(await pageShell(`<p class="s-note"><b>Preview.</b> Status: ${seo.esc(p.status)}${p.status === 'published' && new Date(p.published_at) > new Date() ? ` (scheduled for ${seo.esc(new Date(p.published_at).toLocaleString('en-IN'))})` : ''}.</p>${require('./pages3').postHtml(p, b, [])}`, `Preview: ${p.title}`));
}));
router.post('/blog-categories', requireAdmin('listings'), wrap(async (req, res) => res.status(201).json(await blog.saveCategory(null, req.body || {}))));
router.put('/blog-categories/:id', requireAdmin('listings'), wrap(async (req, res) => res.json(await blog.saveCategory(id(req), req.body || {}))));
router.delete('/blog-categories/:id', requireAdmin('listings'), wrap(async (req, res) => { await blog.removeCategory(id(req)); res.json({ ok: true }); }));

// ---- company pages ----
router.get('/company-pages', requireAdmin('read'), wrap(async (_req, res) => res.json(await company.list())));
router.get('/company-pages/:slug', requireAdmin('read'), wrap(async (req, res) => { const p = await company.get(req.params.slug); if (!p) return res.status(404).json({ error: 'Not found' }); res.json(p); }));
router.put('/company-pages/:slug', requireAdmin('*'), wrap(async (req, res) => { const p = await company.save(req.params.slug, req.body || {}); await audit(req, 'company_page_save', 'company', req.params.slug, {}); res.json(p); }));
router.post('/company-pages/:slug/reset', requireAdmin('*'), wrap(async (req, res) => { await company.reset(req.params.slug); res.json({ ok: true }); }));

// ---- SEO manager ----
const PAGES = [['/', 'Home'], ['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/features', 'Features'], ['/telegram-bots', 'Telegram bots'], ['/security', 'Security'], ['/faq', 'FAQ'], ['/contact', 'Contact'], ['/gift-cards', 'Gift cards'],
  ['/about', 'About'], ['/team', 'Team'], ['/leadership', 'Leadership'], ['/blog', 'Blog'], ['/our-mission', 'Our mission'], ['/our-vision', 'Our vision'], ['/company-history', 'Company history'], ['/careers', 'Careers'], ['/press', 'Press'], ['/company-achievements', 'Achievements']];
router.get('/seo/pages', requireAdmin('read'), wrap(async (_req, res) => {
  const ov = await seo.overrides(); const entries = new Set((await require('./seoRoutes').entries()).map((e) => e.p));
  res.json({ site: seo.base(), pages: PAGES.map(([p, name]) => ({ path: p, name, override: ov.get(p) || null, in_sitemap: entries.has(p), indexable: !(ov.get(p) && /noindex/i.test(ov.get(p).robots || '')) })), home_defaults: seo.HOME });
}));
router.put('/seo/page', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const p = String(b.path || '');
  if (!/^\/[a-z0-9/_-]*$/i.test(p) || p.length > 200) throw new AppError('Invalid path', 400);
  const t = (k, n) => String(b[k] || '').trim().slice(0, n) || null;
  const canon = t('canonical', 300); if (canon && !/^https:\/\//.test(canon)) throw new AppError('Canonical must start with https://', 400);
  const rob = t('robots', 80); if (rob && !/^(index|noindex|follow|nofollow|none|all|noarchive|nosnippet|max-image-preview:(none|standard|large)|,|\s)+$/i.test(rob)) throw new AppError('Invalid robots directive', 400);
  for (const k of ['og_image', 'twitter_image']) { const v = t(k, 300); if (v && !/^(https:\/\/|\/)/.test(v)) throw new AppError(`${k} must be an https:// or / address`, 400); }
  await db.query(`INSERT INTO seo_settings(path,title,description,keywords,canonical,robots,og_image,twitter_image,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
    ON CONFLICT (path) DO UPDATE SET title=$2,description=$3,keywords=$4,canonical=$5,robots=$6,og_image=$7,twitter_image=$8,updated_at=now()`,
  [p, t('title', 120), t('description', 300), t('keywords', 300), canon, rob, t('og_image', 300), t('twitter_image', 300)]);
  seo.invalidate(); await audit(req, 'seo_page_save', 'seo', p, {}); res.json({ ok: true });
}));
router.delete('/seo/page', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM seo_settings WHERE path=$1', [String(req.query.path || '')]); seo.invalidate(); res.json({ ok: true }); }));
router.get('/seo/social', requireAdmin('read'), wrap(async (_req, res) => res.json({ links: (await db.getSetting('social_links', {})) || {}, email: process.env.SUPPORT_EMAIL || '' })));
router.put('/seo/social', requireAdmin('*'), wrap(async (req, res) => {
  const src = (req.body || {}).links || {}; const out = {};
  for (const k of ['linkedin', 'x', 'instagram', 'facebook', 'youtube', 'github', 'telegram']) { const v = String(src[k] || '').trim(); if (v) { if (!/^https:\/\/[^\s]+$/.test(v)) throw new AppError(`${k}: use a full https:// address`, 400); out[k] = v.slice(0, 200); } }
  await db.setSetting('social_links', out); await audit(req, 'social_links', 'seo', null, {}); res.json({ links: out });
}));
router.get('/seo/redirects', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM redirects ORDER BY id DESC LIMIT 500')).rows)));
router.post('/seo/redirects', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const from = String(b.from_path || '').trim(); const to = String(b.to_path || '').trim(); const code = b.code === 302 || b.code === '302' ? 302 : 301;
  if (!/^\/[A-Za-z0-9/_.-]*$/.test(from) || from === '/' || /^\/(api|superadmin|app)(\/|$)/.test(from)) throw new AppError('From path must start with / and cannot be /, /api, /app or /superadmin', 400);
  if (!/^(\/[^\s]*|https:\/\/[^\s]+)$/.test(to) || to === from) throw new AppError('To must be a / path or an https:// address, different from From', 400);
  try { const r = (await db.query('INSERT INTO redirects(from_path,to_path,code) VALUES ($1,$2,$3) RETURNING *', [from.replace(/\/+$/, '') || '/', to, code])).rows[0]; require('./seoRoutes').invalidateRedirects(); res.status(201).json(r); }
  catch (e) { if (e.code === '23505') throw new AppError('A redirect from that path already exists', 409); throw e; }
}));
router.put('/seo/redirects/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('UPDATE redirects SET active=$2 WHERE id=$1', [id(req), !!(req.body || {}).active]); require('./seoRoutes').invalidateRedirects(); res.json({ ok: true }); }));
router.delete('/seo/redirects/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM redirects WHERE id=$1', [id(req)]); require('./seoRoutes').invalidateRedirects(); res.json({ ok: true }); }));
router.post('/seo/audit', requireAdmin('*'), wrap(async (req, res) => { const r = await seoAudit.run(); await audit(req, 'seo_audit', 'seo', r.id, { issues: r.issue_count }); res.json(r); }));
router.get('/seo/audits', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT id,run_at,pages,issue_count,summary FROM seo_audits ORDER BY id DESC LIMIT 20')).rows)));
router.get('/seo/audits/:id', requireAdmin('read'), wrap(async (req, res) => { const r = (await db.query('SELECT * FROM seo_audits WHERE id=$1', [id(req)])).rows[0]; if (!r) return res.status(404).json({ error: 'Not found' }); res.json(r); }));

// ---- testimonials (shown on the home page only when published) ----
router.get('/testimonials', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM testimonials ORDER BY sort_order,id')).rows)));
router.post('/testimonials', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const name = String(b.name || '').trim().slice(0, 80); const quote = String(b.quote || '').trim().slice(0, 600);
  if (name.length < 2 || quote.length < 10) throw new AppError('Name and a quote of at least 10 characters are required', 400);
  if (b.permission !== true && b.permission !== 'true') throw new AppError('Confirm that this is a real testimonial and you have permission to publish it', 400);
  const r = (await db.query('INSERT INTO testimonials(name,role,quote,published) VALUES ($1,$2,$3,$4) RETURNING *', [name, String(b.role || '').trim().slice(0, 80) || null, quote, b.published === true || b.published === 'true'])).rows[0];
  require('../services/homeBlocks').invalidate(); res.status(201).json(r);
}));
router.put('/testimonials/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('UPDATE testimonials SET published=$2 WHERE id=$1', [id(req), !!(req.body || {}).published]); require('../services/homeBlocks').invalidate(); res.json({ ok: true }); }));
router.delete('/testimonials/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM testimonials WHERE id=$1', [id(req)]); require('../services/homeBlocks').invalidate(); res.json({ ok: true }); }));

module.exports = router;
