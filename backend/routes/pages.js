'use strict';
// Server-rendered entry pages: landing (/), the app shell (/app) and legal pages (/legal/*). The configured site name is injected everywhere.
const fs = require('fs');
const path = require('path');
const router = require('express').Router();
const db = require('../db');
const brand = require('../services/brand');
const { renderBody, escHtml } = require('../services/legalPages');
const config = require('../../config');
const giveaways = require('../services/giveaways');
const proofs = require('../services/proofs');
const lib = require('../services/sectionLibrary');
const seoTpl = require('../services/seoTemplates');
const U = require('../services/siteUrls');
const giftStore = require('../services/giftStore');

const PUB = path.join(__dirname, '..', '..', 'frontend', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const PAGES_DIR = path.join(__dirname, '..', '..', 'frontend', 'pages');
const SITE_PAGES = { '/': 'home', '/how-it-works': 'how-it-works', '/pricing': 'pricing', '/features': 'features', '/telegram-bots': 'telegram', '/security': 'security', '/faq': 'faq', '/contact': 'contact' };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

let brandCache = { at: 0, html: ['', ''], count: 0 };
async function brandMarquee() {
  if (Date.now() - brandCache.at < 300000) return brandCache;
  try {
    const rows = (await db.query('SELECT slug,name,image_path,image_ext FROM gift_brands WHERE active ORDER BY sort_order, name')).rows;
    const pick = (list) => list.map((r) => `<img src="${escHtml(giftStore.imageUrl(r))}" width="240" height="80" loading="lazy" alt="${escHtml(r.name)} gift card">`).join('');
    const n = Math.min(rows.length, 40); const a = rows.slice(0, Math.ceil(n / 2)); const c = rows.slice(Math.ceil(n / 2), n);
    brandCache = { at: Date.now(), count: rows.length, html: [pick(a) + pick(a), pick(c) + pick(c)] };
  } catch { brandCache = { at: Date.now() - 240000, count: 0, html: ['', ''] }; }
  return brandCache;
}
async function channelCards() {
  const wa = await require('../services/whatsapp').publicInfo(); const ai = await require('../services/aiAssistant').publicInfo();
  return (wa ? '<div class="ch-c"><h3>WhatsApp</h3><p>Check your balance and create listings by sending a message.</p></div>' : '') + (ai ? '<div class="ch-c"><h3>Assistant</h3><p>Ask the robot in the corner of any page about your balance, listings or withdrawals.</p></div>' : '');
}
async function inject(html, seoPath) {
  const b = await brand.get();
  if (html.includes('{{BRAND_MARQUEE}}') || html.includes('{{CHANNEL_CARDS}}')) {
    const m = await brandMarquee(); const cc = await channelCards();
    html = html.replace('{{BRAND_MARQUEE_2}}', m.html[1]).replace('{{BRAND_MARQUEE}}', m.html[0]).replace(/\{\{BRAND_COUNT\}\}/g, m.count ? `${m.count}+` : 'Many').replace('{{CHANNEL_CARDS}}', cc);
  }
  await require('../services/siteShell').warm();
  const out = U.phpify(brand.apply(html, b.name).replace(/\{\{FOOT_CREDITS\}\}/g, require('../services/siteShell').credits()).replace(/\{\{LOGO\}\}/g, b.logo).replace(/\{\{FAVICON\}\}/g, b.favicon).replace(/\{\{NAME\}\}/g, escHtml(b.name)).replace(/\{\{TOPIC_LINKS\}\}/g, lib.TOPICS.map((t) => `<a href="/explore/${t.slug}">${escHtml(t.name)}</a>`).join('')).replace(/\{\{TOPIC_TOTAL\}\}/g, lib.total().toLocaleString('en-IN')).replace(/\{\{OG\}\}/g, b.ogImage));
  const sh = require('../services/siteShell'); const hb = html.includes('{{HOME_') ? await require('../services/homeBlocks').build() : {};
  let res2 = out.replace(/\{\{(HOME_[A-Z]+)\}\}/g, (_m, k) => hb[k] || '').replace(/\{\{FOOTER_COLS\}\}/g, sh.footerCols('h4'));
  if (seoPath) res2 = await require('../services/seo').enhance(res2, { path: seoPath, b });
  return res2;
}

for (const [route, file] of Object.entries(SITE_PAGES)) {
  const serve = wrap(async (_req, res) => {
    const html = fs.readFileSync(path.join(PAGES_DIR, `${file}.html`), 'utf8').replace(/\{\{SITEURL\}\}/g, base());
    res.set('Cache-Control', 'no-cache').type('html').send(await inject(html, route));
  });
  if (route === '/') router.get('/', serve); else router.get(route, serve);
}
router.get('/app', wrap(async (_req, res) => { res.set('Cache-Control', 'no-cache').type('html').send(await inject(read('index.html'))); }));

const shell = (title, inner, b) => U.phpify(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)} · ${escHtml(b.name)}</title><link rel="icon" href="${escHtml(b.favicon)}"><link rel="stylesheet" href="/css/landing.css"><link rel="stylesheet" href="/css/legal.css"><link rel="stylesheet" href="/css/seo.css"><link rel="stylesheet" href="/css/motion.css"></head>
<body class="legal"><header class="lg-top"><a class="lg-brand" href="/"><img src="${escHtml(b.logo)}" width="28" height="28" alt="">${escHtml(b.name)}</a><nav><a href="/legal">All policies</a><a href="/app#/login" class="lg-btn">Login</a></nav></header>
<main class="lg-main">${inner}</main><footer class="lg-foot">© ${new Date().getFullYear()} ${escHtml(b.name)} · <a href="/">Home</a> · <a href="/legal">Legal</a><div class="credits">${require('../services/siteShell').credits()}</div></footer><script src="/js/cookie-consent.js"></script><script src="/js/chatwidget.js" defer></script><script src="/js/motion.js"></script></body></html>`);

router.get('/legal', wrap(async (_req, res) => {
  const b = await brand.get();
  const rows = (await db.query('SELECT slug,title,summary FROM legal_pages WHERE published ORDER BY sort_order')).rows;
  res.type('html').send(shell('Legal and policies', `<h1>Legal and policies</h1><p class="lead">Every policy has its own page. Search or pick one below.</p><input id="lgq" class="lg-search" type="search" placeholder="Search policies" aria-label="Search policies"><div class="lg-grid" id="lggrid">${rows.map((r) => `<a class="lg-card" href="/legal/${escHtml(r.slug)}"><b>${escHtml(r.title)}</b><span>${escHtml(String(r.summary || '').replace(/\{\{SITE\}\}/g, b.name))}</span></a>`).join('')}</div><script src="/js/legal-search.js"></script>`, b));
}));
const legalHandler = (0, wrap(async (req, res) => {
  const b = await brand.get();
  const p = (await db.query('SELECT slug,title,body,updated_at FROM legal_pages WHERE slug=$1 AND published', [req.params.slug])).rows[0];
  if (!p) return res.status(404).type('html').send(shell('Not found', '<h1>Page not found</h1><p><a href="/legal">See all policies</a></p>', b));
  const all = (await db.query('SELECT slug,title FROM legal_pages WHERE published ORDER BY sort_order')).rows; const ix = all.findIndex((r) => r.slug === p.slug);
  const pn = `<nav class="ex-nav">${all[ix - 1] ? `<a href="/legal/${escHtml(all[ix - 1].slug)}">&larr; ${escHtml(all[ix - 1].title)}</a>` : '<span></span>'}${all[ix + 1] ? `<a href="/legal/${escHtml(all[ix + 1].slug)}">${escHtml(all[ix + 1].title)} &rarr;</a>` : '<span></span>'}</nav>`;
  res.type('html').send(shell(p.title, `<p class="meta"><a href="/legal">All policies</a></p><article><h1>${escHtml(p.title)}</h1><p class="meta">Last updated ${new Date(p.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>${renderBody(p.body, b.name)}</article>${pn}`, b));
}));
const base = () => String(config.websiteUrl || '').replace(/\/+$/, '');
router.get('/robots.txt', (_req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /superadmin\nDisallow: /api\n${base() ? `Sitemap: ${base()}/sitemap.xml\n` : ''}`));
router.get('/.well-known/security.txt', (_req, res) => res.type('text/plain').send(`Contact: mailto:${process.env.SUPPORT_EMAIL || 'support@example.com'}\nPreferred-Languages: en\n`));

// ---- blog + SEO pages (edited in Admin > Content) ----
const seoShell = (p, inner, b, canonical) => U.phpify(seoShell0(p, inner, b, canonical));
const seoShell0 = (p, inner, b, canonical) => {
  const title = p.meta_title || p.title; const desc = p.meta_description || p.excerpt || '';
  const ogImg = p.cover_path ? `/media/${p.cover_path}` : b.ogImage;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)} | ${escHtml(b.name)}</title><meta name="description" content="${escHtml(desc)}">${p.keywords ? `<meta name="keywords" content="${escHtml(p.keywords)}">` : ''}
${canonical ? `<link rel="canonical" href="${escHtml(canonical)}">` : ''}<meta property="og:type" content="article"><meta property="og:title" content="${escHtml(title)}"><meta property="og:description" content="${escHtml(desc)}"><meta property="og:image" content="${escHtml(ogImg)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${escHtml(b.favicon)}"><link rel="stylesheet" href="/css/landing.css"><link rel="stylesheet" href="/css/legal.css"><link rel="stylesheet" href="/css/seo.css"><link rel="stylesheet" href="/css/motion.css"></head>
<body class="legal"><header class="lg-top"><a class="lg-brand" href="/"><img src="${escHtml(b.logo)}" width="28" height="28" alt="">${escHtml(b.name)}</a><nav><a href="/blog">Blog</a><a href="/winners">Winners</a><a href="/app#/login" class="lg-btn">Login</a></nav></header>
<main class="lg-main">${inner}</main><footer class="lg-foot">&copy; ${new Date().getFullYear()} ${escHtml(b.name)} &middot; <a href="/">Home</a> &middot; <a href="/blog">Blog</a> &middot; <a href="/legal">Legal</a><div class="credits">${require('../services/siteShell').credits()}</div></footer><script src="/js/cookie-consent.js"></script><script src="/js/chatwidget.js" defer></script><script src="/js/motion.js"></script></body></html>`;
};
router.get('/blog', wrap(async (_req, res) => {
  const b = await brand.get();
  const rows = (await db.query(`SELECT slug,title,excerpt,cover_path,published_at FROM cms_pages WHERE kind='blog' AND status='published' ORDER BY published_at DESC LIMIT 100`)).rows;
  res.type('html').send(seoShell({ title: 'Blog', meta_description: `News, guides and tips from ${b.name}.` }, `<h1>Blog</h1><p class="lead">Guides and updates from ${escHtml(b.name)}.</p><div class="lg-grid">${rows.map((r) => `<a class="lg-card" href="/blog/${escHtml(r.slug)}">${r.cover_path ? `<img src="/media/${escHtml(r.cover_path)}" alt="" style="width:100%;border-radius:10px;margin-bottom:8px">` : ''}<b>${escHtml(r.title)}</b><span>${escHtml(r.excerpt || '')}</span></a>`).join('') || '<p>No posts yet.</p>'}</div>`, b, `${base()}/blog`));
}));
async function cmsPage(kind, req, res) {
  const b = await brand.get();
  const p = (await db.query(`SELECT * FROM cms_pages WHERE kind=$1 AND slug=$2 AND status='published'`, [kind, req.params.slug])).rows[0];
  if (!p) return res.status(404).type('html').send(shell('Not found', '<h1>Page not found</h1><p><a href="/blog">Read the blog</a></p>', b));
  const url = `${base()}${kind === 'blog' ? U.postHref(p.slug) : U.seoHref(p.slug)}`;
  const ld = { '@context': 'https://schema.org', '@type': kind === 'blog' ? 'BlogPosting' : 'WebPage', headline: p.title, description: p.meta_description || p.excerpt || '', datePublished: p.published_at, dateModified: p.updated_at, publisher: { '@type': 'Organization', name: b.name } };
  const tpl = kind === 'seo' && p.template_id ? await seoTpl.get(p.template_id) : null;
  if (tpl) {
    const fl = seoTpl.faqLd(p); const ld2 = [ld, fl].filter(Boolean).map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('');
    return res.type('html').send(seoShell(p, `${seoTpl.render(tpl.html, p, b.name)}${ld2}`, b, url));
  }
  res.type('html').send(seoShell(p, `<article><h1>${escHtml(p.title)}</h1>${kind === 'blog' && p.published_at ? `<p class="meta">${new Date(p.published_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>` : ''}${p.cover_path ? `<img src="/media/${escHtml(p.cover_path)}" alt="" style="width:100%;border-radius:12px;margin:12px 0">` : ''}${renderBody(p.body, b.name)}</article><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`, b, url));
}
router.get('/blog/:slug', (req, res) => res.redirect(301, U.postHref(req.params.slug)));
router.get('/p/:slug', (req, res) => res.redirect(301, U.seoHref(req.params.slug)));

// ---- public winners wall ----
router.get('/winners', wrap(async (_req, res) => {
  const b = await brand.get();
  const rows = (await db.query(`SELECT w.code,w.position,(w.photo_path IS NOT NULL) has_photo,u.full_name,g.title,g.period,g.prize_title,g.ends_at FROM giveaway_winners w JOIN users u ON u.id=w.user_id JOIN giveaways g ON g.id=w.giveaway_id WHERE w.show_public AND w.status<>'rejected' ORDER BY g.ends_at DESC, w.position LIMIT 200`)).rows;
  const card = (r) => `<div class="lg-card">${r.has_photo ? `<img src="/winner-photo/${escHtml(r.code)}" alt="" loading="lazy" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;margin-bottom:8px">` : ''}<b>${escHtml(giveaways.mask(r.full_name))}</b><span>${escHtml(r.period)} giveaway: ${escHtml(r.title)}<br>Prize: ${escHtml(r.prize_title)}</span></div>`;
  const group = (p) => { const x = rows.filter((r) => r.period === p); return x.length ? `<h2>${p[0].toUpperCase() + p.slice(1)} winners</h2><div class="lg-grid">${x.map(card).join('')}</div>` : ''; };
  res.type('html').send(seoShell({ title: 'Giveaway winners', meta_description: `Winners of ${b.name} daily, weekly and monthly giveaways.` }, `<h1>Giveaway winners</h1>${['daily', 'weekly', 'monthly', 'custom'].map(group).join('') || '<p>No winners yet.</p>'}`, b, `${base()}/winners`));
}));
router.get('/winner-photo/:code', wrap(async (req, res) => {
  const w = (await db.query('SELECT photo_path FROM giveaway_winners WHERE code=$1 AND show_public AND photo_path IS NOT NULL', [req.params.code])).rows[0];
  if (!w) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=600').sendFile(proofs.fileFor(w.photo_path));
}));


// ---- /explore: 2,000+ guide sections, split over one page per topic ----
const exShell = (title, desc, inner, b, canonical) => seoShell({ title, meta_description: desc }, inner, b, canonical);
router.get('/explore', wrap(async (_req, res) => {
  const b = await brand.get();
  const cards = lib.TOPICS.map((t) => `<a class="lg-card ex-topic" href="/explore-${t.slug}"><b>${escHtml(t.name)}</b><span>${escHtml(t.intro)}</span><em>${t.facts.length * lib.FORMATS.length} sections</em></a>`).join('');
  res.type('html').send(exShell('Guides and answers', `${lib.total()} short guides about selling, wallets, withdrawals, gift cards and more on ${b.name}.`, `<h1>Guides and answers</h1><p class="lead">${lib.total().toLocaleString('en-IN')} short sections about ${escHtml(b.name)}, organised into ${lib.TOPICS.length} topics. Pick a topic to read it on its own page.</p><div class="lg-grid ex-grid">${cards}</div>`, b, `${base()}/explore.php`));
}));
router.get('/explore/:topic', (req, res) => res.redirect(301, U.exploreHref(req.params.topic)));
const exploreHandler = (0, wrap(async (req, res) => {
  const b = await brand.get(); const t = lib.find(req.params.topic);
  if (!t) return res.status(404).type('html').send(shell('Not found', '<h1>Topic not found</h1><p><a href="/explore">See all topics</a></p>', b));
  const sec = lib.sectionsFor(t); const site = (x) => escHtml(x).replace(/\{SITE\}/g, escHtml(b.name));
  const i = lib.TOPICS.indexOf(t); const prev = lib.TOPICS[i - 1]; const next = lib.TOPICS[i + 1];
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: sec.filter((x) => x.kind === 'faq').map((x) => ({ '@type': 'Question', name: x.title, acceptedAnswer: { '@type': 'Answer', text: x.body.replace(/\{SITE\}/g, b.name) } })) };
  const body = sec.map((x) => `<section class="ex-sec k-${x.kind}" id="s${x.n}"><i>${x.n}</i><div><h2>${site(x.title)}</h2><p>${site(x.body)}</p></div></section>`).join('');
  res.type('html').send(exShell(`${t.name} - guide`, `${t.intro} ${sec.length} short answers about ${t.name.toLowerCase()} on ${b.name}.`,
    `<p class="meta"><a href="/explore">All topics</a></p><h1>${escHtml(t.name)}</h1><p class="lead">${escHtml(t.intro)}</p><div class="ex-list">${body}</div><nav class="ex-nav">${prev ? `<a href="/explore/${prev.slug}">&larr; ${escHtml(prev.name)}</a>` : '<span></span>'}${next ? `<a href="/explore/${next.slug}">${escHtml(next.name)} &rarr;</a>` : '<span></span>'}</nav><script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g, '\\u003c')}</script>`, b, `${base()}${U.exploreHref(t.slug)}`));
}));

router.get('/sitemap.xml', wrap(async (_req, res) => {
  const u = base(); const urls = [['/', 1.0], ['/how-it-works', 0.9], ['/pricing', 0.9], ['/features', 0.9], ['/telegram', 0.7], ['/security', 0.7], ['/faq', 0.7], ['/contact', 0.6], ['/blog', 0.8], ['/winners', 0.5], ['/legal', 0.4], ['/explore', 0.6]];
  lib.TOPICS.forEach((t) => urls.push([U.exploreHref(t.slug), 0.6]));
  (await require('./pages2').urlsForSitemap().catch(() => [])).forEach((x) => urls.push(x));
  (await db.query(`SELECT slug FROM legal_pages WHERE published`)).rows.forEach((r) => urls.push([U.legalHref(r.slug), 0.3]));
  (await db.query(`SELECT kind,slug,updated_at FROM cms_pages WHERE status='published'`)).rows.forEach((r) => urls.push([r.kind === 'blog' ? U.postHref(r.slug) : U.seoHref(r.slug), 0.7, r.updated_at]));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(([p, pr, d]) => `<url><loc>${escHtml(u + p)}</loc>${d ? `<lastmod>${new Date(d).toISOString()}</lastmod>` : ''}<priority>${pr}</priority></url>`).join('')}</urlset>`);
}));

// ---- old .php addresses: 301 to the clean address (query string kept) ----
router.get(/^\/([a-zA-Z0-9-]{1,80})\.php$/, (req, res) => { const t = U.stripPhp(`/${req.params[0].toLowerCase()}`); const q = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''; res.redirect(301, `${t}${q}`); });
// ---- old /legal/<name>, /explore/<topic>, /blog/<slug>, /p/<slug> ----
router.get(/^\/(legal|explore|blog|p)\/([a-z0-9-]+)$/, (req, res, next) => { const t = U.mapPath(req.path); return t ? res.redirect(301, t) : next(); });
// ---- one address per page: /<name> ----
router.get('/:name', wrap(async (req, res, next) => {
  const name = String(req.params.name).toLowerCase(); let m;
  if (!/^[a-z0-9-]{1,80}$/.test(name)) return next();
  if ((m = name.match(/^explore-([a-z0-9-]+)$/)) && lib.find(m[1])) { req.params.topic = m[1]; return exploreHandler(req, res, next); }
  if ((m = name.match(/^post-([a-z0-9-]+)$/))) { req.params.slug = m[1]; return cmsPage('blog', req, res); }
  const legal = (await db.query('SELECT 1 FROM legal_pages WHERE slug=$1 AND published', [U.legalSlug(name)])).rowCount;
  if (legal) { req.params.slug = U.legalSlug(name); return legalHandler(req, res, next); }
  const seo = (await db.query(`SELECT 1 FROM cms_pages WHERE kind='seo' AND slug=$1 AND status='published'`, [name])).rowCount;
  if (seo) { req.params.slug = name; return cmsPage('seo', req, res); }
  return next();
}));

module.exports = router;
