'use strict';
// Every public page has its own clean address (/privacy-policy, /pricing ...). The site is served by Node, so these are ordinary routes.
// Old addresses that end in .php (and the older /legal/<name> style) are redirected to the clean address.
const MARKETING = { '/how-it-works': 'how-it-works', '/pricing': 'pricing', '/features': 'features', '/telegram': 'telegram', '/security': 'security', '/faq': 'faq', '/contact': 'contact' };
const FIXED = { '/legal': '/legal', '/blog': '/blog', '/winners': '/winners', '/explore': '/explore', '/': '/' };
Object.keys(MARKETING).forEach((p) => { FIXED[p] = p; });
const LEGAL_NAMES = { terms: 'terms-and-conditions', privacy: 'privacy-policy', cookies: 'cookie-policy', security: 'security-policy', 'refund-cancellation': 'refund-and-cancellation-policy' };
const legalFile = (slug) => LEGAL_NAMES[slug] || slug;
const legalSlug = (file) => Object.keys(LEGAL_NAMES).find((k) => LEGAL_NAMES[k] === file) || file;
const legalHref = (slug) => `/${legalFile(slug)}`;
const exploreHref = (t) => `/explore-${t}`;
const postHref = (s) => `/post-${s}`;
const seoHref = (s) => `/${s}`;
/** Old-style path -> clean path (or null when the path is not a public page). */
function mapPath(p) {
  if (FIXED[p]) return FIXED[p];
  let m;
  if ((m = p.match(/^\/legal\/([a-z0-9-]+)$/))) return legalHref(m[1]);
  if ((m = p.match(/^\/explore\/([a-z0-9-]+)$/))) return exploreHref(m[1]);
  if ((m = p.match(/^\/blog\/([a-z0-9-]+)$/))) return postHref(m[1]);
  if ((m = p.match(/^\/p\/([a-z0-9-]+)$/))) return seoHref(m[1]);
  return null;
}
/** Rewrite internal links in rendered HTML to the clean addresses. */
const phpify = (html) => String(html).replace(/href="(\/[^"#?]*)([#?][^"]*)?"/g, (m, p0, rest) => { const p = /\.php$/i.test(p0) ? stripPhp(p0) : p0; const n = mapPath(p) || (p !== p0 ? p : null); return n ? `href="${n}${rest || ''}"` : m; });
const stripPhp = (p) => String(p).replace(/\.php$/i, '').replace(/^\/index$/, '/') || '/';
module.exports = { stripPhp, MARKETING, legalFile, legalSlug, legalHref, exploreHref, postHref, seoHref, mapPath, phpify };
