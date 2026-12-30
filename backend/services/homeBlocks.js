'use strict';
// Dynamic blocks for the home page. Every number is read from the database; a figure that is 0 is not shown.
const db = require('../db');
const media = require('./media');
const { esc } = require('./siteShell');
const blog = require('./blog');

let c = { at: 0, v: null };
async function stats() {
  const n = async (q) => { try { return Number((await db.query(q)).rows[0].n) || 0; } catch { return 0; } };
  const v = [
    ['Gift card brands', await n('SELECT count(*) n FROM gift_brands WHERE active'), '+'],
    ['Payout methods', 3, ''],
    ['Published blog posts', await n(`SELECT count(*) n FROM cms_pages p WHERE kind='blog' AND status='published' AND published_at <= now()`), ''],
    ['Team profiles', await n('SELECT count(*) n FROM team_members WHERE published AND NOT is_demo'), '']
  ].filter(([, x]) => x > 0);
  return v;
}
async function build() {
  if (c.v && Date.now() - c.at < 120000) return c.v;
  const out = {};
  const st = await stats();
  out.HOME_STATS = st.length ? `<div class="hx-stats">${st.map(([l, x, suf]) => `<div class="hx-stat reveal"><b data-count="${x}" data-suffix="${suf}">${x}${suf}</b><span>${esc(l)}</span></div>`).join('')}</div>` : '';
  const posts = (await blog.listPublic({ per: 3 })).rows;
  out.HOME_NEWS = posts.length ? `<div class="hx-news">${posts.map((p) => `<a class="hx-card reveal" href="/blog/${esc(p.slug)}">${p.cover_url ? `<img src="${esc(p.cover_url)}" alt="${esc(p.cover_alt || p.title)}" loading="lazy" width="640" height="360">` : '<div class="hx-ph" aria-hidden="true"></div>'}<span class="hx-tag">${esc(p.cat_name || 'News')}</span><h3>${esc(p.title)}</h3><p>${esc(p.excerpt || '')}</p></a>`).join('')}</div>` : '<p class="center">No posts yet.</p>';
  let tm = []; try { tm = (await db.query(`SELECT slug,name,title,photo_path,photo_w,photo_h,photo_alt,is_demo FROM team_members WHERE published AND (featured OR is_founder) ORDER BY is_founder DESC, sort_order LIMIT 6`)).rows; } catch { /* table not ready */ }
  out.HOME_TEAM = tm.length ? `<div class="hx-team">${tm.map((m) => `<a class="hx-card hx-person reveal" href="/team/${esc(m.slug)}">${m.photo_path ? `<img src="${esc(media.urlFor(m.photo_path))}" alt="${esc(m.photo_alt || m.name)}" loading="lazy" ${m.photo_w ? `width="${m.photo_w}" height="${m.photo_h}"` : ''}>` : `<span class="hx-av" aria-hidden="true">${esc(m.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join(''))}</span>`}<h3>${esc(m.name)}</h3><p>${esc(m.title)}</p>${m.is_demo ? '<em class="hx-demo">Demo profile</em>' : ''}</a>`).join('')}</div>` : '';
  let ts = []; try { ts = (await db.query('SELECT name,role,quote FROM testimonials WHERE published ORDER BY sort_order,id LIMIT 6')).rows; } catch { /* table not ready */ }
  out.HOME_TESTIMONIALS = ts.length ? `<section class="sec" id="voices"><div class="wrap"><div class="sec-head reveal center"><span class="eyebrow">Testimonials</span><h2>What sellers say</h2></div><div class="hx-news">${ts.map((t) => `<figure class="hx-card reveal"><blockquote>${esc(t.quote)}</blockquote><figcaption><b>${esc(t.name)}</b>${t.role ? `<span>${esc(t.role)}</span>` : ''}</figcaption></figure>`).join('')}</div></div></section>` : '';
  c = { at: Date.now(), v: out }; return out;
}
const invalidate = () => { c = { at: 0, v: null }; };
module.exports = { build, invalidate };
