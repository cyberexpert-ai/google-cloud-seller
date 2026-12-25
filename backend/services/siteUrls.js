'use strict';
// Every public page has its own file-style address that ends in .php (privacy-policy.php, pricing.php ...).
// The site is served by Node, so these are ordinary routes; the .php ending is only part of the address.
const MARKETING = { '/how-it-works': 'how-it-works', '/pricing': 'pricing', '/features': 'features', '/telegram': 'telegram', '/security': 'security', '/faq': 'faq', '/contact': 'contact' };
const FIXED = { '/legal': '/legal.php', '/blog': '/blog.php', '/winners': '/winners.php', '/explore': '/explore.php', '/': '/' };
Object.keys(MARKETING).forEach((p) => { FIXED[p] = `${p}.php`; });
const LEGAL_NAMES = { terms: 'terms-and-conditions', privacy: 'privacy-policy', cookies: 'cookie-policy', security: 'security-policy', 'refund-cancellation': 'refund-and-cancellation-policy' };
const legalFile = (slug) => LEGAL_NAMES[slug] || slug;
const legalSlug = (file) => Object.keys(LEGAL_NAMES).find((k) => LEGAL_NAMES[k] === file) || file;
const legalHref = (slug) => `/${legalFile(slug)}.php`;
const exploreHref = (t) => `/explore-${t}.php`;
const postHref = (s) => `/post-${s}.php`;
const seoHref = (s) => `/${s}.php`;
/** Old-style path -> new .php path (or null when the path is not a public page). */
function mapPath(p) {
  if (FIXED[p]) return FIXED[p];
  let m;
  if ((m = p.match(/^\/legal\/([a-z0-9-]+)$/))) return legalHref(m[1]);
  if ((m = p.match(/^\/explore\/([a-z0-9-]+)$/))) return exploreHref(m[1]);
  if ((m = p.match(/^\/blog\/([a-z0-9-]+)$/))) return postHref(m[1]);
  if ((m = p.match(/^\/p\/([a-z0-9-]+)$/))) return seoHref(m[1]);
  return null;
}
/** Rewrite internal links in rendered HTML to the .php addresses. */
const phpify = (html) => String(html).replace(/href="(\/[^"#?]*)([#?][^"]*)?"/g, (m, p, rest) => { const n = mapPath(p); return n ? `href="${n}${rest || ''}"` : m; });
module.exports = { MARKETING, legalFile, legalSlug, legalHref, exploreHref, postHref, seoHref, mapPath, phpify };
