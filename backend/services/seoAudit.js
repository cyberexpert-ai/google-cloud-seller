'use strict';
// SEO audit: crawls the site's own public pages over loopback HTTP, checks what a crawler would see, and stores the report.
// It cannot see what Google has indexed (that needs Search Console); it checks that pages are indexable and well formed.
const db = require('../db');
const config = require('../../config');
const seo = require('./seo');

const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i')); return m ? (m[2] != null ? m[2] : m[3]) : null; };
const dec = (t) => String(t || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
async function fetchT(url, opts = {}, ms = 9000) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { return await fetch(url, { ...opts, signal: c.signal, redirect: 'manual' }); } finally { clearTimeout(t); } }
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }

function analyse(path, status, html, issues) {
  const add = (type, severity, detail) => issues.push({ type, severity, path, detail });
  const page = { path, status, title: '', desc: '', links: [] };
  if (status !== 200) { add('page_status', 'error', `Returned HTTP ${status}`); return page; }
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0]; const body = html.slice(head.length);
  page.title = dec((head.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]); const metaBy = (k, v) => { const t = metas.find((x) => (attr(x, k) || '').toLowerCase() === v); return t ? dec(attr(t, 'content')) : null; };
  page.desc = (metaBy('name', 'description') || '').trim();
  if (!page.title) add('missing_title', 'error', 'No <title>'); else if (page.title.length > 70) add('long_title', 'warning', `Title is ${page.title.length} characters (aim for 60 or fewer)`); else if (page.title.length < 10) add('short_title', 'warning', 'Title is very short');
  if (!page.desc) add('missing_description', 'error', 'No meta description'); else if (page.desc.length > 170) add('long_description', 'warning', `Description is ${page.desc.length} characters`); else if (page.desc.length < 50) add('short_description', 'warning', 'Description is very short');
  const h1 = (body.match(/<h1\b/gi) || []).length; if (h1 === 0) add('missing_h1', 'error', 'No H1'); if (h1 > 1) add('multiple_h1', 'warning', `${h1} H1 headings`);
  const canon = (head.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i) || [])[0]; const cu = canon ? attr(canon, 'href') : null;
  const robots = (metaBy('name', 'robots') || '').toLowerCase();
  if (!cu) add('missing_canonical', 'error', 'No canonical link');
  else if (cu.replace(/\/$/, '') !== (seo.base() + path).replace(/\/$/, '')) add('canonical_differs', 'warning', `Canonical is ${cu}`);
  if (/noindex/.test(robots)) add('noindex_in_sitemap', 'error', 'Page is in the sitemap but has noindex');
  if (!metaBy('property', 'og:image')) add('missing_og_image', 'warning', 'No og:image');
  if (!metaBy('name', 'twitter:card')) add('missing_twitter_card', 'warning', 'No Twitter card');
  [...body.matchAll(/<img\b[^>]*>/gi)].forEach((m) => { if (attr(m[0], 'alt') === null) add('missing_alt', 'error', `Image without alt: ${(attr(m[0], 'src') || '').slice(0, 100)}`); });
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].forEach((m) => {
    let j; try { j = JSON.parse(m[1]); } catch { add('invalid_jsonld', 'error', 'JSON-LD does not parse'); return; }
    const t = j['@type']; const need = { Organization: ['name', 'url'], WebSite: ['name', 'url'], WebPage: ['name', 'url'], Article: ['headline', 'datePublished', 'image', 'author', 'publisher'], Person: ['name'], BreadcrumbList: ['itemListElement'] }[t];
    if (!j['@context']) add('invalid_jsonld', 'error', `${t}: missing @context`);
    (need || []).forEach((k) => { if (j[k] == null || j[k] === '') add('invalid_jsonld', 'error', `${t}: missing ${k}`); });
  });
  if (/\{\{[A-Z_]+\}\}/.test(html)) add('raw_placeholder', 'error', 'Raw {{PLACEHOLDER}} text in the page');
  page.links = [...body.matchAll(/<a\b[^>]*href=["']([^"'#]+)[^"']*["']/gi)].map((m) => dec(m[1])).filter((h) => h.startsWith('/') && !h.startsWith('//'));
  return page;
}

async function run(origin) {
  origin = origin || process.env.SEO_AUDIT_ORIGIN || `http://127.0.0.1:${config.port}`;
  const entries = (await require('../routes/seoRoutes').entries()).map((e) => e.p);
  const paths = entries.filter((p) => !/^\/(help-center|gift-cards)\/.+\/.+/.test(p)).slice(0, 220); // deep generated pages are sampled out
  const issues = []; const pages = [];
  await pool(paths, 6, async (p) => {
    try { const r = await fetchT(origin + p); const html = r.status === 200 ? await r.text() : ''; pages.push(analyse(p, r.status, html, issues)); }
    catch (e) { issues.push({ type: 'page_status', severity: 'error', path: p, detail: `Could not fetch (${e.name})` }); }
  });
  // duplicates
  for (const [key, type, label] of [['title', 'duplicate_title', 'title'], ['desc', 'duplicate_description', 'description']]) {
    const m = new Map(); pages.filter((x) => x[key]).forEach((x) => m.set(x[key], [...(m.get(x[key]) || []), x.path]));
    for (const [v, ps] of m) if (ps.length > 1) ps.forEach((p) => issues.push({ type, severity: 'warning', path: p, detail: `Same ${label} as ${ps.filter((q) => q !== p).slice(0, 3).join(', ')}: ${v.slice(0, 60)}` }));
  }
  // broken internal links
  const known = new Set(paths); const from = new Map();
  pages.forEach((pg) => pg.links.forEach((l) => { const u = l.split('?')[0]; if (!/^\/(app|superadmin|api|webhooks)(\/|$)/.test(u) && !/\.(css|js|svg|png|jpg|webp|ico|mp4|webm|xml|txt)$/i.test(u) && !known.has(u)) from.set(u, [...(from.get(u) || []), pg.path]); }));
  const targets = [...from.keys()].slice(0, 250);
  await pool(targets, 6, async (u) => {
    try { let r = await fetchT(origin + u); let hops = 0; while ([301, 302, 307, 308].includes(r.status) && hops++ < 3) { const loc = r.headers.get('location') || ''; if (!loc.startsWith('/')) break; r = await fetchT(origin + loc); }
      if (r.status >= 400) from.get(u).slice(0, 3).forEach((src) => issues.push({ type: 'broken_link', severity: 'error', path: src, detail: `Link to ${u} returns HTTP ${r.status}` })); }
    catch { /* network hiccup: not reported as broken */ }
  });
  // sitemap + robots
  try {
    const sm = await (await fetchT(origin + '/sitemap.xml')).text(); const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    if (new Set(locs).size !== locs.length) issues.push({ type: 'sitemap', severity: 'error', path: '/sitemap.xml', detail: 'Duplicate URLs in sitemap' });
    if (locs.length > 50000) issues.push({ type: 'sitemap', severity: 'error', path: '/sitemap.xml', detail: 'More than 50,000 URLs' });
    locs.filter((l) => !l.startsWith(seo.base() + '/')).slice(0, 5).forEach((l) => issues.push({ type: 'sitemap', severity: 'error', path: '/sitemap.xml', detail: `URL is not on ${seo.base()}: ${l}` }));
    locs.filter((l) => /\/(superadmin|api|app)(\/|$)/.test(l)).forEach((l) => issues.push({ type: 'sitemap', severity: 'error', path: '/sitemap.xml', detail: `Private URL listed: ${l}` }));
    const rb = await (await fetchT(origin + '/robots.txt')).text(); if (!/^Sitemap:\s*https?:\/\//im.test(rb)) issues.push({ type: 'robots', severity: 'error', path: '/robots.txt', detail: 'robots.txt has no Sitemap line' });
  } catch (e) { issues.push({ type: 'sitemap', severity: 'error', path: '/sitemap.xml', detail: `Could not read sitemap or robots (${e.name})` }); }
  const summary = {}; issues.forEach((i) => { summary[i.type] = (summary[i.type] || 0) + 1; });
  const row = (await db.query('INSERT INTO seo_audits(pages,issue_count,summary,issues) VALUES ($1,$2,$3,$4) RETURNING id,run_at', [pages.length, issues.length, JSON.stringify(summary), JSON.stringify(issues.slice(0, 2000))])).rows[0];
  return { id: row.id, run_at: row.run_at, pages: pages.length, links_checked: targets.length, issue_count: issues.length, summary, issues: issues.slice(0, 2000) };
}
module.exports = { run, analyse };
