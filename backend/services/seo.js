'use strict';
// Release 2.2: one place for page metadata (title, description, canonical, robots, Open Graph, Twitter) and JSON-LD.
// Admin > SEO manager can override title/description/keywords/canonical/robots/images for any path (table seo_settings).
const db = require('../db');
const config = require('../../config');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = () => String(config.websiteUrl || '').replace(/\/+$/, '');
const abs = (u) => (!u ? '' : /^https?:\/\//i.test(u) ? u : base() + (u.startsWith('/') ? u : '/' + u));
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };

const HOME = {
  title: 'ZOVO Seller - Sell Authorised Services & Withdraw to UPI, Bank or Gift Card',
  description: 'Sell authorised services, keep your earnings secure and withdraw by UPI, bank transfer or a choice of 325+ gift card payout options.',
  keywords: 'ZOVO Seller, Clickdev Inc., Sell Authorised Services, ZOVO Seller India, UPI Withdrawal, Gift Card Payouts, Online Seller Platform, ZOVO Seller Login, ZOVO Seller Official Website'
};

let cache = { at: 0, map: new Map() };
async function overrides() {
  if (Date.now() - cache.at < 30000) return cache.map;
  try { cache = { at: Date.now(), map: new Map((await db.query('SELECT * FROM seo_settings')).rows.map((r) => [r.path, r])) }; } catch { cache.at = Date.now(); }
  return cache.map;
}
const invalidate = () => { cache = { at: 0, map: new Map() }; };

async function socials() {
  try { const v = await db.getSetting('social_links', {}); return Object.values(v || {}).map(String).filter((u) => /^https:\/\//.test(u)).slice(0, 10); } catch { return []; }
}

/** Organization + WebSite JSON-LD. Only facts that are configured or published are included. */
async function orgLd(b, founder) {
  const email = process.env.SUPPORT_EMAIL || '';
  const same = await socials();
  const org = { '@context': 'https://schema.org', '@type': 'Organization', '@id': base() + '/#organization', name: b.name, url: base() + '/', logo: abs(b.logo), parentOrganization: { '@type': 'Organization', name: 'Clickdev Inc.' } };
  if (founder) org.founder = { '@type': 'Person', name: founder.name, url: base() + '/team/' + founder.slug };
  if (same.length) org.sameAs = same;
  if (email) org.contactPoint = { '@type': 'ContactPoint', contactType: 'customer support', email, url: base() + '/contact' };
  return org;
}
const websiteLd = (b) => ({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': base() + '/#website', name: b.name, alternateName: ['ZOVO', 'ZOVO Seller'], url: base() + '/', publisher: { '@id': base() + '/#organization' }, inLanguage: 'en-IN' });
const webPageLd = (o) => ({ '@context': 'https://schema.org', '@type': o.type || 'WebPage', name: o.title, description: o.description, url: o.url, isPartOf: { '@id': base() + '/#website' }, inLanguage: 'en-IN' });
const breadcrumbLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })) });
const ldTags = (list) => list.filter(Boolean).map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('');

/** Visible breadcrumb trail (semantic nav). */
const crumbsHtml = (items) => `<nav class="s-crumbs" aria-label="Breadcrumb"><ol>${items.map(([n, p], i) => `<li>${i < items.length - 1 ? `<a href="${esc(p)}">${esc(n)}</a>` : `<span aria-current="page">${esc(n)}</span>`}</li>`).join('')}</ol></nav>`;

/**
 * Build the <head> metadata block.
 * o: { path, title (full), description, keywords, image, type, robots, canonical, publishedTime, modifiedTime }
 */
async function metaTags(b, o) {
  const ov = (await overrides()).get(o.path) || {};
  const title = ov.title || o.title; const description = clip(ov.description || o.description || '', 300);
  const keywords = ov.keywords || o.keywords || '';
  const canonical = ov.canonical || o.canonical || (o.path ? base() + o.path : '');
  const robots = ov.robots || o.robots || 'index, follow, max-image-preview:large';
  const img = abs(ov.og_image || o.image || b.ogImage); const timg = abs(ov.twitter_image || ov.og_image || o.image || b.ogImage);
  const t = [`<title>${esc(title)}</title>`, `<meta name="description" content="${esc(description)}">`];
  if (keywords) t.push(`<meta name="keywords" content="${esc(keywords)}">`);
  t.push(`<meta name="robots" content="${esc(robots)}">`);
  if (canonical) t.push(`<link rel="canonical" href="${esc(canonical)}">`, `<meta property="og:url" content="${esc(canonical)}">`);
  t.push(`<meta property="og:type" content="${esc(o.type || 'website')}">`, `<meta property="og:site_name" content="${esc(b.name)}">`, `<meta property="og:locale" content="en_IN">`,
    `<meta property="og:title" content="${esc(title)}">`, `<meta property="og:description" content="${esc(description)}">`);
  if (img) t.push(`<meta property="og:image" content="${esc(img)}">`);
  t.push(`<meta name="twitter:card" content="summary_large_image">`, `<meta name="twitter:title" content="${esc(title)}">`, `<meta name="twitter:description" content="${esc(description)}">`);
  if (timg) t.push(`<meta name="twitter:image" content="${esc(timg)}">`);
  if (o.publishedTime) t.push(`<meta property="article:published_time" content="${esc(new Date(o.publishedTime).toISOString())}">`);
  if (o.modifiedTime) t.push(`<meta property="article:modified_time" content="${esc(new Date(o.modifiedTime).toISOString())}">`);
  t.push('<meta name="theme-color" content="#047857">');
  return t.join('\n');
}

const RE_STRIP = [/<title>[\s\S]*?<\/title>/i, /<meta\s+name="description"[^>]*>/i, /<meta\s+name="keywords"[^>]*>/i, /<meta\s+name="robots"[^>]*>/i, /<link\s+rel="canonical"[^>]*>/i, /<meta\s+name="theme-color"[^>]*>/i];

/**
 * Rewrite the head of a static marketing page: strip the old title/description/OG tags and insert the full set.
 * Adds WebPage + BreadcrumbList (+ Organization/WebSite on the home page) JSON-LD.
 */
async function enhance(html, { path, b, crumbs, ldExtra, type, ldType, meta, defaults }) {
  const dec = (t) => String(t).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const old = (re) => { const m = html.match(re); return m ? dec(m[1]) : ''; };
  const dTitle = old(/<title>([\s\S]*?)<\/title>/i).replace(/\s+/g, ' ').trim(); const dDesc = old(/<meta\s+name="description"\s+content="([^"]*)"/i);
  let h = html;
  RE_STRIP.forEach((re) => { h = h.replace(re, ''); });
  h = h.replace(/<meta\s+property="og:[^>]*>/gi, '').replace(/<meta\s+name="twitter:[^>]*>/gi, '');
  h = h.replace(/<link\s+rel="(?:shortcut icon|icon|apple-touch-icon)"[^>]*>/gi, ''); // one consistent icon set below
  const isHome = path === '/';
  const para = [...html.matchAll(/<p(?![^>]*class="(?:meta|credits|lead-in)")[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => dec(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()).find((t) => t.length >= 50);
  const fallback = dec(String(para || (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const d = isHome ? HOME : (defaults || { title: dTitle || b.name, description: dDesc });
  if (!isHome) { let desc = d.description || dDesc || fallback; if (desc.length < 70) desc = `${desc}${desc && !/[.!?]$/.test(desc) ? '.' : ''} ${b.name}: sell authorised services and withdraw to UPI, bank or gift card.`.trim(); d.description = clip(desc, 160); }
  const title = isHome ? d.title : (/\|/.test(d.title) || d.title.includes(b.name) ? d.title : `${d.title} | ${b.name}`);
  const tags = await metaTags(b, { path, title, description: d.description || dDesc, keywords: d.keywords, type: type || 'website', ...(meta || {}) });
  const eff = (await overrides()).get(path) || {};
  const effTitle = eff.title || title; const effDesc = eff.description || d.description || dDesc;
  const founder = isHome ? (await db.query(`SELECT name,slug FROM team_members WHERE is_founder AND published ORDER BY id LIMIT 1`).then((r) => r.rows[0]).catch(() => null)) : null;
  const ld = [];
  if (isHome) ld.push(await orgLd(b, founder), websiteLd(b));
  ld.push(webPageLd({ title: effTitle, description: effDesc, url: base() + path, type: ldType || ldExtraType(path) }));
  const trail = crumbs || (isHome ? null : [['Home', '/'], [String(defaults && defaults.title || dTitle).split(/\s+[|-]\s+/)[0].trim() || path, path]]);
  if (trail) ld.push(breadcrumbLd(trail));
  (ldExtra || []).forEach((x) => ld.push(x));
  return h.replace(/<\/head>/i, `${tags}\n${iconTags(b)}\n${ldTags(ld)}\n</head>`);
}
/** Favicon set. Google shows a favicon only when it is a multiple of 48px and the file is reachable; SVG + PNG 48/96/192 + /favicon.ico cover every crawler and browser. */
const iconTags = (b) => `<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="48x48" href="/assets/favicon-48.png"><link rel="icon" type="image/png" sizes="96x96" href="/assets/favicon-96.png"><link rel="icon" type="image/png" sizes="192x192" href="/assets/logo-192.png">${/\.svg$/i.test(b.favicon || '') ? `<link rel="icon" type="image/svg+xml" href="${esc(b.favicon)}">` : ''}<link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">`;
const ldExtraType = (p) => ({ '/about': 'AboutPage', '/contact': 'ContactPage', '/faq': 'FAQPage' }[p] || 'WebPage');

/** Paths that must never be indexed. Served with X-Robots-Tag because robots.txt has no Disallow lines. */
const NOINDEX = /^\/(app|superadmin|api|webhooks|media-private)(\/|$)/;

module.exports = { HOME, esc, base, abs, clip, metaTags, enhance, orgLd, websiteLd, webPageLd, breadcrumbLd, ldTags, crumbsHtml, overrides, invalidate, NOINDEX };
