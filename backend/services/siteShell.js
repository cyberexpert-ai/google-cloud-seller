'use strict';
// Shared page shell for the server-rendered pages added in 1.9 (team, help center, gift card pages, etc.).
const db = require('../db');
const U = require('./siteUrls');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let cache = { at: 0, html: '<span>&#127470;&#127475; Made in India</span><span>Presented by <b>Clickdev Inc.</b></span>' };
/** Footer credit line. Admin controls it in Admin > Sign-in and site (made in India, presented by, optional "supported by" names). */
async function warm() {
  if (Date.now() - cache.at < 60000) return cache.html;
  try {
    const g = async (k, d) => db.getSetting(k, d);
    const parts = [];
    if (await g('made_in_india', true)) parts.push('<span>&#127470;&#127475; Made in India</span>');
    const pb = await g('presented_by', 'Clickdev Inc.'); if (pb) parts.push(`<span>Presented by <b>${esc(pb)}</b></span>`);
    const names = String(await g('supported_by_names', '')).split(',').map((x) => x.trim()).filter(Boolean);
    if ((await g('supported_by_enabled', false)) && names.length) parts.push(`<span>${esc(await g('supported_by_label', 'Supported by'))} <b>${names.map(esc).join(', ')}</b></span>`);
    cache = { at: Date.now(), html: parts.join('') };
  } catch { cache.at = Date.now(); }
  return cache.html;
}
const credits = () => cache.html;

const NAV = [['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/gift-cards', 'Gift cards'], ['/help-center', 'Help center'], ['/team', 'Team'], ['/about', 'About']];
function page({ b, title, desc, inner, canonical, ld, wide }) {
  const nav = NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join('');
  return U.phpify(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | ${esc(b.name)}</title><meta name="description" content="${esc(desc || '')}">${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc || '')}"><meta property="og:image" content="${esc(b.ogImage)}"><meta name="theme-color" content="#047857">
<link rel="icon" href="${esc(b.favicon)}"><link rel="stylesheet" href="/css/landing.css"><link rel="stylesheet" href="/css/legal.css"><link rel="stylesheet" href="/css/seo.css"><link rel="stylesheet" href="/css/motion.css"><link rel="stylesheet" href="/css/site19.css">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body class="legal s19"><header class="s-top"><a class="lg-brand" href="/"><img src="${esc(b.logo)}" width="30" height="30" alt="">${esc(b.name)}</a><nav class="s-nav" id="snav">${nav}<span class="s-mob"><a class="lg-btn" href="/app#/login">Login</a><a class="lg-btn alt" href="/app#/register">Register</a></span></nav><span class="s-cta"><a href="/app#/login">Login</a><a class="lg-btn" href="/app#/register">Register</a></span><button class="s-burger" id="sburger" aria-label="Menu" aria-expanded="false"><i></i><i></i><i></i></button></header>
<main class="${wide ? 's-main wide' : 's-main'}">${inner}</main>
<footer class="s-foot"><div class="s-foot-grid"><div><a class="lg-brand" href="/"><img src="${esc(b.logo)}" width="26" height="26" alt="">${esc(b.name)}</a><p>Sell authorised services. Withdraw to Bank, UPI or Gift Card.</p></div><div><b>Explore</b><a href="/gift-cards">Gift card brands</a><a href="/help-center">Help center</a><a href="/glossary">Glossary</a><a href="/safety-tips">Safety tips</a><a href="/status">Status</a></div><div><b>Company</b><a href="/about">About</a><a href="/team">Team</a><a href="/changelog">What is new</a><a href="/contact">Contact</a><a href="/site-map">Site map</a></div><div><b>Legal</b><a href="/legal">All policies</a><a href="/privacy-policy">Privacy</a><a href="/terms-and-conditions">Terms</a><a href="/security-policy">Security</a></div></div>
<div class="credits">${credits()}</div><div class="s-copy">&copy; ${new Date().getFullYear()} ${esc(b.name)}. All rights reserved.</div></footer>
<script src="/js/cookie-consent.js"></script><script src="/js/chatwidget.js" defer></script><script src="/js/site19.js" defer></script><script src="/js/motion.js"></script></body></html>`);
}
module.exports = { page, esc, warm, credits };
