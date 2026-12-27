'use strict';
// Landing-page blocks generated from live data: 20 guide sections (8 cards each), brand sections per category, team preview, safety tips.
const db = require('../db');
const lib = require('./sectionLibrary');
const hub = require('./contentHub');
const giftStore = require('./giftStore');
const team = require('./team');
const { esc } = require('./siteShell');
const ICONS = ['\u{1F680}', '\u{1F4B8}', '\u{1F6E1}\uFE0F', '\u{1F381}', '\u{1F4F1}', '\u{1F9FE}', '\u{1F4AC}', '\u{2705}'];
let cache = { at: 0, html: {} };
const sec = (num, title, intro, more, grid, cls = '') => `<section class="xblk ${cls} reveal"><div class="wrap"><div class="xhead"><span class="xnum">${num}</span><div><h3>${title}</h3><p>${intro}</p></div>${more}</div><div class="xgrid">${grid}</div></div></section>`;
async function build(siteName) {
  const sub = (t) => String(t).replace(/\{SITE\}/g, siteName); const out = [];
  // 1) every guide topic, 13 sections each (8 cards per section)
  lib.TOPICS.forEach((t, ti) => {
    const all = lib.sectionsFor(t); const parts = Math.ceil(all.length / 8);
    for (let p = 0; p < parts; p++) {
      const chunk = all.slice(p * 8, p * 8 + 8);
      out.push(sec(String(out.length + 1).padStart(3, '0'), `${esc(t.name)} <small>${p + 1}/${parts}</small>`, esc(t.intro), `<a class="xmore" href="/help-center/${t.slug}">All ${all.length} answers &rarr;</a>`,
        chunk.map((x, i) => `<a class="xcard" style="--d:${i * 60}ms" href="/help-center/${t.slug}/${x.n}"><i>${ICONS[(ti + i) % ICONS.length]}</i><b>${esc(sub(x.title))}</b><span>${esc(sub(x.body)).slice(0, 150)}</span></a>`).join('')));
    }
  });
  // 2) brands by category, 8 per section
  const rows = (await db.query('SELECT slug,name,category,image_path,image_ext FROM gift_brands WHERE active ORDER BY sort_order,name')).rows;
  const byCat = new Map(); rows.forEach((r) => { const c = r.category || 'Shopping'; if (!byCat.has(c)) byCat.set(c, []); byCat.get(c).push(r); });
  [...byCat.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([c, list]) => {
    const parts = Math.ceil(list.length / 8);
    for (let p = 0; p < parts; p++) {
      out.push(sec(String(out.length + 1).padStart(3, '0'), `${esc(c)} gift cards${parts > 1 ? ` <small>${p + 1}/${parts}</small>` : ''}`, `${list.length} brands in this category.`, `<a class="xmore" href="/gift-cards?cat=${encodeURIComponent(c)}">See all &rarr;</a>`,
        list.slice(p * 8, p * 8 + 8).map((r, i) => `<a class="xcard xc-img" style="--d:${i * 60}ms" href="/gift-cards/${esc(r.slug)}"><img src="${esc(giftStore.imageUrl(r))}" width="1200" height="400" alt="${esc(r.name)} gift card" loading="lazy"><b>${esc(r.name)}</b></a>`).join(''), 'xbrand'));
    }
  });
  // 3) team and safety
  const founder = await team.get('tanay-sardar', true).catch(() => null);
  const pub = await team.list({ publishedOnly: true, per: 4 }).catch(() => ({ rows: [] }));
  out.push(sec('&#9733;', `The people behind ${esc(siteName)}`, `${founder ? `Founded by ${esc(founder.name)}. ` : ''}Made in India, presented by Clickdev Inc.`, '<a class="xmore" href="/team">Meet the team &rarr;</a>',
    pub.rows.map((m) => `<a class="xcard" href="/team/${esc(m.slug)}">${m.photo_url ? `<img src="${esc(m.photo_url)}" width="${m.photo_w || ''}" height="${m.photo_h || ''}" alt="${esc(m.name)}" style="max-width:100%;height:auto;border-radius:12px">` : `<i>${esc(m.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join(''))}</i>`}<b>${esc(m.name)}</b><span>${esc(m.title)}</span></a>`).join('')));
  out.push(sec('&#128737;', 'Stay safe', 'Simple habits that stop most scams.', '<a class="xmore" href="/safety-tips">All tips &rarr;</a>', hub.SAFETY.slice(0, 8).map((s2, i) => `<a class="xcard" style="--d:${i * 60}ms" href="/safety-tips"><i>&#10003;</i><b>${esc(s2[0])}</b><span>${esc(s2[1])}</span></a>`).join('')));
  const FIRST = 10;
  return { sections: out, blocks: out.slice(0, FIRST).join('') + `<div id="xmore" data-next="1" class="xmore-sentinel"><a class="lg-btn" href="/help-center">Loading more sections...</a></div>`, count: out.length, cards: lib.total() + rows.length };
}
async function get(siteName) {
  if (Date.now() - cache.at < 120000 && cache.name === siteName) return cache.html;
  try { cache = { at: Date.now(), name: siteName, html: await build(siteName) }; } catch (e) { console.error('landing blocks failed:', e.message); cache = { at: Date.now(), name: siteName, html: { blocks: '', count: 0, cards: 0 } }; }
  return cache.html;
}
const PAGE = 10;
/** Sections after the first ten, delivered on scroll so the first page stays light. */
async function chunk(siteName, page) { const r = await get(siteName); const from = 10 + (page - 1) * PAGE; const part = r.sections.slice(from, from + PAGE); return { html: part.join(''), next: from + PAGE < r.sections.length ? page + 1 : null }; }
module.exports = { get, chunk };
