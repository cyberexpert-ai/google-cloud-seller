'use strict';
// Shared page shell for the server-rendered pages added in 1.9 (team, help center, gift card pages, etc.).
const db = require('../db');
const U = require('./siteUrls');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COMPANY = [['/about', 'About Us'], ['/team', 'Our Team'], ['/leadership', 'Leadership'], ['/careers', 'Careers'], ['/press', 'Press'], ['/blog', 'Blog'], ['/help-center', 'Help center'], ['/winners', 'Winners'], ['/contact', 'Contact Us']];
const PRODUCT = [['/how-it-works', 'How It Works'], ['/features', 'Features'], ['/pricing', 'Pricing'], ['/gift-cards', 'Gift Cards'], ['/security', 'Security'], ['/faq', 'FAQ'], ['/telegram-bots', 'Telegram Bots'], ['/app#/login', 'Login'], ['/app#/register', 'Register']];
const LEGAL = [['/privacy-policy', 'Privacy Policy'], ['/terms-and-conditions', 'Terms & Conditions'], ['/refund-and-cancellation-policy', 'Refund Policy'], ['/disclaimer', 'Disclaimer'], ['/legal/cookies', 'Cookie Policy'], ['/legal', 'All policies']];
const SOCIAL_NAMES = { linkedin: 'LinkedIn', x: 'X', twitter: 'X', instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', github: 'GitHub', telegram: 'Telegram' };
let foot = { at: 0, social: [], email: '' };
/** Footer columns. Social links come from the admin setting "social_links" (only https URLs the owner entered); the contact email from SUPPORT_EMAIL. */
async function footWarm() {
  if (Date.now() - foot.at < 60000) return;
  foot.at = Date.now();
  try { const v = (await db.getSetting('social_links', {})) || {}; foot.social = Object.entries(v).filter(([, u]) => /^https:\/\//.test(String(u))).slice(0, 8).map(([k, u]) => [SOCIAL_NAMES[k] || k, String(u)]); } catch { foot.social = []; }
  foot.email = process.env.SUPPORT_EMAIL || '';
}
const col = (tag, h, items) => `<div><${tag}>${h}</${tag}>${items.map(([u, t]) => `<a href="${u}">${esc(t)}</a>`).join('')}</div>`;
function footerCols(tag = 'b') {
  const soc = foot.social.length ? `<div class="s-social">${foot.social.map(([n, u]) => `<a href="${esc(u)}" rel="noopener nofollow me" target="_blank">${esc(n)}</a>`).join('')}</div>` : '';
  const mail = foot.email ? `<a href="mailto:${esc(foot.email)}">${esc(foot.email)}</a>` : '';
  return col(tag, 'Company', COMPANY) + col(tag, 'Product', PRODUCT) + `<div><${tag}>Legal</${tag}>${LEGAL.map(([u, t]) => `<a href="${u}">${esc(t)}</a>`).join('')}${mail}${soc}</div>`;
}
let cache = { at: 0, html: '<span> Made in India</span><span>Presented by <b>Clickdev Inc.</b></span>' };
/** Footer credit line. Admin controls it in Admin > Sign-in and site (made in India, presented by, optional "supported by" names). */
async function warm() {
  await footWarm();
  if (Date.now() - cache.at < 60000) return cache.html;
  try {
    const g = async (k, d) => db.getSetting(k, d);
    const parts = [];
    if (await g('made_in_india', true)) parts.push('<span> Made in India</span>');
    const pb = await g('presented_by', 'Clickdev Inc.'); if (pb) parts.push(`<span>Presented by <b>${esc(pb)}</b></span>`);
    const names = String(await g('supported_by_names', '')).split(',').map((x) => x.trim()).filter(Boolean);
    if ((await g('supported_by_enabled', false)) && names.length) parts.push(`<span>${esc(await g('supported_by_label', 'Supported by'))} <b>${names.map(esc).join(', ')}</b></span>`);
    cache = { at: Date.now(), html: parts.join('') };
  } catch { cache.at = Date.now(); }
  return cache.html;
}
const credits = () => cache.html;

const NAV = [['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/gift-cards', 'Gift cards'], ['/blog', 'Blog'], ['/team', 'Team'], ['/about', 'About']];
function page({ b, title, desc, inner, canonical, ld, wide }) {
  const nav = NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join('');
  return U.phpify(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${esc(b.name)}</title><meta name="description" content="${esc(desc || '')}">${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc || '')}"><meta property="og:image" content="${esc(b.ogImage)}"><meta name="theme-color" content="#047857">
<link rel="icon" href="${esc(b.favicon)}"><link rel="stylesheet" href="/css/landing.css"><link rel="stylesheet" href="/css/legal.css"><link rel="stylesheet" href="/css/seo.css"><link rel="stylesheet" href="/css/exec25.css"><link rel="stylesheet" href="/css/motion.css"><link rel="stylesheet" href="/css/site19.css"><link rel="stylesheet" href="/css/company22.css">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body class="legal s19"><a class="s-skip" href="#main">Skip to content</a><header class="s-top"><a class="lg-brand" href="/"><img src="${esc(b.logo)}" width="30" height="30" alt="">${esc(b.name)}</a><nav class="s-nav" id="snav">${nav}<span class="s-mob"><a class="lg-btn" href="/app#/login">Login</a><a class="lg-btn alt" href="/app#/register">Register</a></span></nav><span class="s-cta"><a href="/app#/login">Login</a><a class="lg-btn" href="/app#/register">Register</a></span><button class="s-burger" id="sburger" aria-label="Menu" aria-expanded="false"><i></i><i></i><i></i></button></header>
<main id="main" class="${wide ? 's-main wide' : 's-main'}">${inner}</main>
<footer class="s-foot"><div class="s-foot-grid"><div><a class="lg-brand" href="/"><img src="${esc(b.logo)}" width="26" height="26" alt="">${esc(b.name)}</a><p>Sell authorised services. Withdraw to Bank, UPI or Gift Card.</p></div>${footerCols('b')}</div>
<div class="credits">${credits()}</div><div class="s-copy">&copy; ${new Date().getFullYear()} ${esc(b.name)}. All rights reserved.</div></footer>
<script src="/js/cookie-consent.js"></script><script src="/js/chatwidget.js" defer></script><script src="/js/site19.js" defer></script><script src="/js/company22.js" defer></script><script src="/js/exec25.js" defer></script><script src="/js/motion.js"></script></body></html>`);
}
/** Full SEO page: builds the shell, then writes title/description/canonical/robots/OG/Twitter + JSON-LD (see services/seo.js). */
async function pageSeo(o) {
  const seo = require('./seo'); await warm();
  const html = page({ ...o, canonical: undefined, ld: undefined });
  return seo.enhance(html, { path: o.path, b: o.b, crumbs: o.crumbs, ldExtra: [].concat(o.ld || []), type: o.ogType, ldType: o.ldType, meta: { robots: o.robots, image: o.image, canonical: o.canonical, publishedTime: o.published, modifiedTime: o.modified }, defaults: { title: o.title, description: o.desc, keywords: o.keywords } });
}
module.exports = { page, pageSeo, esc, warm, credits, footerCols };
