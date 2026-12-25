'use strict';
// SEO page templates. Admins pick a built-in layout or write their own (HTML with {{placeholders}}) and fill in the fields.
const db = require('../db');
const { renderBody, escHtml: esc } = require('./legalPages');

const PLACEHOLDERS = ['title', 'subtitle', 'body', 'points', 'cards', 'steps', 'terms', 'compare', 'faq', 'cta', 'site', 'date'];
const wrapT = (cls, inner) => `<div class="seo ${cls}">${inner}</div>`;
const hero = '<header class="seo-hero"><h1>{{title}}</h1><p class="seo-sub">{{subtitle}}</p>{{cta}}</header>';
const BUILTIN = [
  ['landing', 'Keyword landing page', 'Big hero, benefit cards, body text, FAQ and a call to action.', wrapT('t-landing', `${hero}<section class="seo-cards">{{cards}}</section><section class="seo-body">{{body}}</section><section>{{faq}}</section><footer class="seo-end">{{cta}}</footer>`)],
  ['article', 'Article / guide', 'Clean reading layout with key points and FAQ.', wrapT('t-article', `<header class="seo-hero left"><h1>{{title}}</h1><p class="seo-sub">{{subtitle}}</p></header><aside class="seo-key"><b>Key points</b>{{points}}</aside><section class="seo-body">{{body}}</section><section>{{faq}}</section>{{cta}}`)],
  ['faq', 'FAQ page', 'Question and answer accordion first, with FAQ structured data for search engines.', wrapT('t-faq', `${hero}<section>{{faq}}</section><section class="seo-body">{{body}}</section>`)],
  ['howto', 'How-to steps', 'Numbered steps with an introduction.', wrapT('t-howto', `${hero}<section class="seo-body">{{body}}</section><section><h2>Steps</h2>{{steps}}</section><section>{{faq}}</section>`)],
  ['comparison', 'Comparison', 'Two-column comparison table (one "Left | Right" pair per line).', wrapT('t-compare', `${hero}<section>{{compare}}</section><section class="seo-body">{{body}}</section><section>{{faq}}</section>{{cta}}`)],
  ['features', 'Feature showcase', 'Grid of feature cards followed by details.', wrapT('t-features', `${hero}<section class="seo-cards big">{{cards}}</section><section class="seo-body">{{body}}</section>{{cta}}`)],
  ['glossary', 'Glossary', 'Terms and definitions ("Term: definition" per line).', wrapT('t-glossary', `<header class="seo-hero left"><h1>{{title}}</h1><p class="seo-sub">{{subtitle}}</p></header>{{terms}}<section class="seo-body">{{body}}</section>`)],
  ['checklist', 'Checklist', 'A tick-list that visitors can follow.', wrapT('t-checklist', `${hero}<section class="seo-check">{{points}}</section><section class="seo-body">{{body}}</section>{{cta}}`)],
  ['announcement', 'Announcement', 'Short news page with a highlighted banner and call to action.', wrapT('t-announce', `<header class="seo-banner"><span>{{date}}</span><h1>{{title}}</h1><p>{{subtitle}}</p>{{cta}}</header><section class="seo-body">{{body}}</section>`)],
  ['minimal', 'Minimal text page', 'Plain heading and text. Good for simple pages.', wrapT('t-min', `<h1>{{title}}</h1><section class="seo-body">{{body}}</section>`)],
];

async function ensureBuiltins() {
  for (const [id, name, description, html] of BUILTIN) {
    await db.query(`INSERT INTO seo_templates(id,name,description,html,builtin) VALUES ($1,$2,$3,$4,true) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,html=EXCLUDED.html WHERE seo_templates.builtin`, [id, name, description, html]);
  }
}
/** Admin-written HTML: drop active content. Only Super Admins can save templates. */
function sanitizeHtml(h) {
  return String(h || '').slice(0, 60000)
    .replace(/<\s*(script|iframe|object|embed|link|meta|base|form)[\s\S]*?(<\s*\/\s*\1\s*>|$)/gi, '')
    .replace(/<\s*(script|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}
const lines = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 60);
const safeUrl = (u) => (/^(\/[^\s]*|https:\/\/[^\s]+)$/.test(String(u || '').trim()) ? String(u).trim() : '');

function parseFaq(text) { return lines(text).map((l) => { const i = l.indexOf('|'); return i > 0 ? { q: l.slice(0, i).trim(), a: l.slice(i + 1).trim() } : null; }).filter(Boolean); }

function context(page, siteName) {
  const f = page.fields || {}; const pts = lines(f.points); const faq = parseFaq(f.faq);
  const cta = safeUrl(f.cta_url) && f.cta_text ? `<a class="seo-cta" href="${esc(safeUrl(f.cta_url))}">${esc(String(f.cta_text).slice(0, 60))}</a>` : '';
  const terms = pts.map((l) => { const i = l.indexOf(':'); return i > 0 ? [l.slice(0, i), l.slice(i + 1)] : null; }).filter(Boolean);
  const compare = pts.map((l) => l.split('|').map((x) => x.trim())).filter((x) => x.length >= 2);
  return {
    title: esc(page.title), subtitle: esc(page.excerpt || ''), body: renderBody(page.body || '', siteName), site: esc(siteName),
    date: page.published_at ? new Date(page.published_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '',
    points: pts.length ? `<ul>${pts.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '',
    cards: pts.length ? pts.map((l, i) => { const [h, ...r] = l.split(':'); return `<div class="seo-card"><i>${i + 1}</i><b>${esc(r.length ? h : l)}</b>${r.length ? `<p>${esc(r.join(':').trim())}</p>` : ''}</div>`; }).join('') : '',
    steps: pts.length ? `<ol class="seo-steps">${pts.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : '',
    terms: terms.length ? `<dl class="seo-terms">${terms.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d.trim())}</dd>`).join('')}</dl>` : '',
    compare: compare.length ? `<table class="seo-compare"><tbody>${compare.map(([a, b], i) => `<tr>${i === 0 ? `<th>${esc(a)}</th><th>${esc(b)}</th>` : `<td>${esc(a)}</td><td>${esc(b)}</td>`}</tr>`).join('')}</tbody></table>` : '',
    faq: faq.length ? `<h2>Frequently asked questions</h2><div class="seo-faq">${faq.map((x) => `<details><summary>${esc(x.q)}</summary><p>${esc(x.a)}</p></details>`).join('')}</div>` : '',
    cta,
  };
}
function render(tpl, page, siteName) {
  const c = context(page, siteName);
  return sanitizeHtml(tpl).replace(/\{\{(\w+)\}\}/g, (_m, k) => (k in c ? c[k] : ''));
}
const faqLd = (page) => { const f = parseFaq((page.fields || {}).faq); return f.length ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: f.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) } : null; };

async function list() { return (await db.query('SELECT id,name,description,html,builtin FROM seo_templates ORDER BY builtin DESC, name')).rows; }
async function get(id) { return id ? (await db.query('SELECT * FROM seo_templates WHERE id=$1', [id])).rows[0] : null; }
async function save({ id, name, description, html }) {
  const slug = String(id || name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (slug.length < 2 || !String(name || '').trim()) throw new Error('Template name is required');
  const ex = await get(slug); if (ex && ex.builtin) throw new Error('Built-in templates cannot be changed. Duplicate it under a new name instead.');
  await db.query(`INSERT INTO seo_templates(id,name,description,html,builtin) VALUES ($1,$2,$3,$4,false) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,html=EXCLUDED.html,updated_at=now()`, [slug, String(name).slice(0, 80), String(description || '').slice(0, 200), sanitizeHtml(html)]);
  return slug;
}
async function remove(id) { await db.query('UPDATE cms_pages SET template_id=NULL WHERE template_id=$1', [id]); await db.query('DELETE FROM seo_templates WHERE id=$1 AND NOT builtin', [id]); }
module.exports = { PLACEHOLDERS, BUILTIN, ensureBuiltins, render, faqLd, list, get, save, remove, sanitizeHtml, safeUrl };
