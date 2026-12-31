'use strict';
// Release 2.2: robots.txt, sitemap.xml, admin-managed redirects, noindex headers for private areas, and a real 404 page.
const router = require('express').Router();
const db = require('../db');
const config = require('../../config');
const brand = require('../services/brand');
const seo = require('../services/seo');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const esc = seo.esc; const base = seo.base;

// Private areas are kept out of the index with a header (robots.txt itself has no Disallow lines).
router.use((req, res, next) => { if (seo.NOINDEX.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });

// Pages that were not built with the SEO shell (legal pages, guides, older blocks) get the same metadata and JSON-LD on the way out.
router.use((req, res, next) => {
  if (req.method !== 'GET' || seo.NOINDEX.test(req.path)) return next();
  const send = res.send.bind(res);
  res.send = function (body) {
    const ct = String(res.get('Content-Type') || '');
    if (typeof body === 'string' && res.statusCode === 200 && /html/i.test(ct) && /<html/i.test(body) && !/twitter:card/.test(body)) {
      res.send = send; res.removeHeader('Content-Length');
      brand.get().then((b) => seo.enhance(body, { path: req.path.length > 1 ? req.path.replace(/\/+$/, '') : '/', b })).then((h) => send(h), () => send(body));
      return res;
    }
    return send(body);
  };
  next();
});

// Admin-managed redirects (301/302). Cached for 30 seconds; the table is small.
let rc = { at: 0, map: new Map() };
async function redirects() {
  if (Date.now() - rc.at < 30000) return rc.map;
  try { rc = { at: Date.now(), map: new Map((await db.query('SELECT id,from_path,to_path,code FROM redirects WHERE active')).rows.map((r) => [r.from_path, r])) }; } catch { rc.at = Date.now(); }
  return rc.map;
}
router.use(wrap(async (req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/superadmin')) return next();
  const r = (await redirects()).get(req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path);
  if (!r) return next();
  db.query('UPDATE redirects SET hits=hits+1 WHERE id=$1', [r.id]).catch(() => {});
  const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  return res.redirect(r.code, r.to_path + (r.to_path.includes('?') ? '' : q));
}));
const invalidateRedirects = () => { rc = { at: 0, map: new Map() }; };

router.get('/robots.txt', (_req, res) => res.set('Cache-Control', 'public, max-age=300').type('text/plain').send(`User-agent: *\nAllow: /\n\nSitemap: ${base()}/sitemap.xml\n`));

const STATIC = [['/', 'daily', 1.0], ['/how-it-works', 'monthly', 0.9], ['/pricing', 'monthly', 0.9], ['/features', 'monthly', 0.9], ['/telegram-bots', 'monthly', 0.7], ['/security', 'monthly', 0.8], ['/faq', 'monthly', 0.7],
  ['/contact', 'yearly', 0.6], ['/gift-cards', 'weekly', 0.8], ['/about', 'monthly', 0.7], ['/team', 'weekly', 0.7], ['/leadership', 'monthly', 0.6], ['/blog', 'daily', 0.8],
  ['/our-mission', 'yearly', 0.5], ['/our-vision', 'yearly', 0.5], ['/company-history', 'yearly', 0.5], ['/careers', 'monthly', 0.4], ['/press', 'monthly', 0.4], ['/company-achievements', 'monthly', 0.4]];
/** Entries: { p, lastmod, changefreq, priority }. Exclusions: admin, app, auth, APIs, drafts, scheduled posts, demo profiles, noindex overrides. */
async function entries() {
  const out = new Map(); const add = (p, cf, pr, d) => { if (!out.has(p)) out.set(p, { p, cf, pr, d }); };
  const now = new Date();
  STATIC.forEach(([p, cf, pr]) => add(p, cf, pr, null));
  const g = async (q) => { try { return (await db.query(q)).rows; } catch { return []; } };
  (await g(`SELECT slug,updated_at,published_at FROM cms_pages WHERE kind='blog' AND status='published' AND published_at<=now()`)).forEach((r) => add(`/blog/${r.slug}`, 'monthly', 0.7, r.updated_at));
  (await g(`SELECT c.slug, max(p.updated_at) d FROM blog_categories c JOIN cms_pages p ON p.category_id=c.id AND p.kind='blog' AND p.status='published' AND p.published_at<=now() GROUP BY c.slug`)).forEach((r) => add(`/blog/category/${r.slug}`, 'weekly', 0.5, r.d));
  (await g(`SELECT slug,updated_at FROM team_members WHERE published AND NOT is_demo`)).forEach((r) => add(`/team/${r.slug}`, 'monthly', 0.5, r.updated_at));
  (await g(`SELECT slug,updated_at FROM company_pages WHERE published`)).forEach((r) => { if (out.has('/' + r.slug)) out.get('/' + r.slug).d = r.updated_at; });
  (await g(`SELECT slug FROM legal_pages WHERE published`)).forEach((r) => add(require('../services/siteUrls').legalHref(r.slug), 'yearly', 0.3, null));
  (await g(`SELECT slug,updated_at FROM cms_pages WHERE kind='seo' AND status='published'`)).forEach((r) => add(`/${r.slug}`, 'monthly', 0.6, r.updated_at));
  (await require('./pages2').urlsForSitemap().catch(() => [])).forEach(([p, pr]) => { if (!/^\/team(\/|$)/.test(p)) add(p, 'monthly', pr, null); });
  const ov = await seo.overrides();
  for (const [p, o] of ov) if (o.robots && /noindex/i.test(o.robots)) out.delete(p);
  void now; return [...out.values()];
}
router.get('/sitemap.xml', wrap(async (_req, res) => {
  const list = await entries(); const u = base();
  res.set('Cache-Control', 'public, max-age=600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${list.map((e) => `<url><loc>${esc(u + e.p)}</loc><lastmod>${new Date(e.d || Date.now()).toISOString().slice(0, 10)}</lastmod><changefreq>${e.cf}</changefreq><priority>${Number(e.pr).toFixed(1)}</priority></url>`).join('')}</urlset>`);
}));

// Real 404 page for every unmatched path (mounted last in server.js).
const notFound = wrap(async (req, res, next) => {
  // Only page requests get the HTML 404. POST routes registered later (Telegram webhooks, WhatsApp) must still be reachable.
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const b = await brand.get();
  res.status(404).set('X-Robots-Tag', 'noindex').type('html').send(await require('../services/siteShell').pageSeo({ b, title: 'Page not found', desc: 'This page does not exist.', path: '/404', robots: 'noindex, follow', inner: `<h1>Page not found</h1><p>The address <code>${esc(req.path.slice(0, 120))}</code> does not exist or has moved.</p><p><a class="lg-btn" href="/">Go to the home page</a> <a class="lg-btn alt" href="/site-map">Browse every page</a></p>` }));
});
module.exports = router; module.exports.entries = entries; module.exports.notFound = notFound; module.exports.invalidateRedirects = invalidateRedirects;
