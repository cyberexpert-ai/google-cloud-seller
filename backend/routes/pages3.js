'use strict';
// Release 2.2 public pages: company pages, leadership, team portfolio, blog. Mounted before pages2 and pages.
const router = require('express').Router();
const db = require('../db');
const brand = require('../services/brand');
const team = require('../services/team');
const blog = require('../services/blog');
const company = require('../services/company');
const media = require('../services/media');
const seo = require('../services/seo');
const { renderBody } = require('../services/legalPages');
const { pageSeo, esc } = require('../services/siteShell');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const base = seo.base;
const initials = (n) => String(n).split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const send = async (res, b, o, status) => { res.status(status || 200).set('Cache-Control', status ? 'no-store' : 'public, max-age=60').type('html').send(await pageSeo({ b, ...o })); };
const notFound = (res, b, what, back = ['/site-map', 'Browse every page']) => send(res, b, { title: 'Page not found', desc: `${what} was not found.`, path: '/404', robots: 'noindex, follow', inner: `<h1>${esc(what)} not found</h1><p><a href="${back[0]}">${esc(back[1])}</a></p>` }, 404);
const hero = (pill, h1, p) => `<header class="s-hero s-rise"><span class="pill">${esc(pill)}</span><h1>${esc(h1)}</h1><p>${esc(p)}</p></header>`;

// ---- legacy addresses ----
router.get('/telegram', (_req, res) => res.redirect(301, '/telegram-bots'));
router.get(/^\/post-([a-z0-9-]{1,80})$/, (req, res) => res.redirect(301, `/blog/${req.params[0]}`));

// ---- about ----
router.get('/about', wrap(async (_req, res) => {
  const b = await brand.get(); const f = await team.get('tanay-sardar', true);
  const brands = Number((await db.query('SELECT count(*) n FROM gift_brands WHERE active')).rows[0].n);
  const crumbs = [['Home', '/'], ['About Us', '/about']];
  await send(res, b, { title: `About ${b.name}`, desc: `${b.name} is a marketplace to sell authorised cloud-related services and withdraw to UPI, bank or gift card. Presented by Clickdev Inc.`, path: '/about', crumbs, ldType: 'AboutPage', inner:
    `${seo.crumbsHtml(crumbs)}${hero('About us', `About ${b.name}`, 'A marketplace for authorised cloud-related services, built in India for sellers who want fast, safe and transparent payouts.')}
<section class="s-stat s-rise"><div><b>3</b>payout methods: Bank, UPI, Gift Card</div>${brands ? `<div><b data-count="${brands}" data-suffix="+">${brands}+</b>gift card brands</div>` : ''}<div><b>24/7</b>live chat, assistant and bots</div><div><b>0</b>passwords or OTPs ever requested</div></section>
<section><h2>What we do</h2><p>You submit a screenshot of an authorised service, you see your price instantly, and once the listing is approved the amount is credited to your wallet. From the wallet you can withdraw to a bank account, a UPI ID or a gift card.</p>
<h2>How we work</h2><p>Every payout is confirmed before it is shown as successful. If something fails, the amount goes back to your wallet exactly once. Gift codes and payout details are stored encrypted, and we never ask for a password, an OTP or a private key.</p>
<h2>Who is behind it</h2><p>${esc(b.name)} is made in India and presented by <b>Clickdev Inc.</b></p></section>
<nav class="s-chips" aria-label="Company pages"><a href="/our-mission">Our mission</a><a href="/our-vision">Our vision</a><a href="/company-history">Company history</a><a href="/leadership">Leadership</a><a href="/team">Our team</a><a href="/company-achievements">Achievements</a><a href="/careers">Careers</a><a href="/press">Press</a></nav>
${f ? `<div class="s-cta-box s-rise"><div><b>Founder and CEO</b><br>${esc(f.name)}</div><a class="lg-btn" href="/team/${esc(f.slug)}">Meet the founder</a></div>` : ''}
<div class="s-cta-box s-rise"><div><b>Questions?</b><br>Chat with us. You do not need an account.</div><a class="lg-btn" href="/contact">Contact us</a></div>` });
}));

// ---- company pages ----
for (const slug of ['our-mission', 'our-vision', 'company-history', 'careers', 'press', 'company-achievements']) {
  router.get(`/${slug}`, wrap(async (_req, res) => {
    const b = await brand.get(); const p = await company.get(slug);
    if (!p || !p.published) return notFound(res, b, 'Page');
    const crumbs = [['Home', '/'], ['About Us', '/about'], [p.title, `/${slug}`]];
    let extra = '';
    if (slug === 'company-achievements') {
      const rows = [['Gift card brands', (await db.query('SELECT count(*) n FROM gift_brands WHERE active')).rows[0].n, '+'], ['Payout methods', 3, ''], ['Blog posts published', (await db.query(`SELECT count(*) n FROM cms_pages WHERE kind='blog' AND status='published' AND published_at<=now()`)).rows[0].n, '']].filter((r) => Number(r[1]) > 0);
      extra = `<section class="s-stat s-rise">${rows.map(([l, n, s]) => `<div><b data-count="${Number(n)}" data-suffix="${s}">${Number(n)}${s}</b>${esc(l)}</div>`).join('')}</section>`;
    }
    await send(res, b, { title: p.title, desc: p.meta_description || `${p.title} at ${b.name}.`, path: `/${slug}`, crumbs, inner: `${seo.crumbsHtml(crumbs)}${hero('Company', p.title, p.meta_description || '')}${extra}<article class="s-article">${renderBody(p.body, b.name)}</article>
<div class="s-cta-box s-rise"><div><b>Want to know more?</b><br>Reach the team from the Contact page.</div><a class="lg-btn" href="/contact">Contact us</a></div>` });
  }));
}

// ---- team portfolio ----
const MGMT = /(head|manager|chief|officer|director|advisor)/i;
const dep = (m) => esc(m.department || 'Team');
const personCard = (m, eager) => `<a class="s-card s-person s-rise" href="/team/${esc(m.slug)}" data-name="${esc(m.name)} ${esc(m.title)}">${m.photo_url ? `<img class="s-photo" src="${esc(m.photo_url)}" ${m.photo_w ? `width="${m.photo_w}" height="${m.photo_h}"` : ''} alt="${esc(m.photo_alt || m.name)}" ${eager ? '' : 'loading="lazy" decoding="async"'}>` : `<div class="s-ph" aria-hidden="true">${esc(initials(m.name))}</div>`}<b>${esc(m.name)}</b><span>${esc(m.title)}</span><small>${dep(m)}</small>${m.is_demo ? '<em class="s-demo">Demo profile</em>' : ''}</a>`;
const teamNav = (cur) => `<nav class="s-chips" aria-label="Team sections">${[['/team', 'Everyone'], ['/leadership', 'Leadership'], ['/team/founder', 'Founder'], ['/team/co-founder', 'Co-founder'], ['/team/management', 'Management']].map(([h, t]) => `<a href="${h}" class="${cur === h ? 'on' : ''}">${t}</a>`).join('')}</nav>`;
const demoNote = (rows) => (rows.some((m) => m.is_demo) ? '<p class="s-note">Profiles marked <b>Demo profile</b> are fictional sample content used to show how team pages work. They are not real employees and are replaced by the admin as real people join.</p>' : '');

router.get('/team', wrap(async (req, res) => {
  const b = await brand.get(); const d = String(req.query.department || '').slice(0, 80); const pg = Math.max(1, parseInt(req.query.page, 10) || 1);
  const r = await team.list({ publishedOnly: true, department: d, page: pg, per: 60, q: String(req.query.q || '').slice(0, 60) });
  const crumbs = [['Home', '/'], ['Our Team', '/team']];
  const pages = Math.max(1, Math.ceil(r.total / 60));
  await send(res, b, { title: 'Our team', desc: `Meet the founder, leadership and teams behind ${b.name}.`, path: '/team', crumbs, wide: true, ldType: 'CollectionPage', robots: d || pg > 1 ? 'noindex, follow' : undefined, inner:
    `${seo.crumbsHtml(crumbs)}${hero('Our team', `The people behind ${b.name}`, 'Founder, leadership and teams. Every person has their own page.')}${teamNav('/team')}
<input class="s-search" type="search" data-filter=".s-person" placeholder="Search by name or role" aria-label="Search team">
<div class="s-chips"><a href="/team" class="${d ? '' : 'on'}">All departments</a>${r.departments.map((x) => `<a href="/team?department=${encodeURIComponent(x.department)}" class="${d === x.department ? 'on' : ''}">${esc(x.department || 'Other')} (${x.n})</a>`).join('')}</div>
${demoNote(r.rows)}<div class="s-grid">${r.rows.map((m, i) => personCard(m, i < 4)).join('') || '<p>No team members are published yet.</p>'}</div>
${pages > 1 ? `<div class="s-pager">${pg > 1 ? `<a href="/team?page=${pg - 1}">&larr; Prev</a>` : ''}<span>${pg} / ${pages}</span>${pg < pages ? `<a href="/team?page=${pg + 1}">Next &rarr;</a>` : ''}</div>` : ''}` });
}));
router.get('/leadership', wrap(async (_req, res) => {
  const b = await brand.get(); const p = await company.get('leadership'); const all = (await team.list({ publishedOnly: true, per: 200 })).rows;
  const lead = all.filter((m) => m.is_founder || m.department === 'Executive Leadership' || /^chief|co-founder/i.test(m.title));
  const crumbs = [['Home', '/'], ['Our Team', '/team'], ['Leadership', '/leadership']];
  await send(res, b, { title: 'Leadership', desc: (p && p.meta_description) || `The founder and leadership team of ${b.name}.`, path: '/leadership', crumbs, wide: true, inner:
    `${seo.crumbsHtml(crumbs)}${hero('Leadership', `Leadership at ${b.name}`, (p && p.meta_description) || '')}${teamNav('/leadership')}<article class="s-article">${p ? renderBody(p.body, b.name) : ''}</article>${demoNote(lead)}<div class="s-grid">${lead.map((m, i) => personCard(m, i < 4)).join('')}</div>` });
}));
router.get('/team/management', wrap(async (_req, res) => {
  const b = await brand.get(); const all = (await team.list({ publishedOnly: true, per: 200 })).rows; const mg = all.filter((m) => MGMT.test(m.title) && !m.is_founder);
  const crumbs = [['Home', '/'], ['Our Team', '/team'], ['Management', '/team/management']];
  await send(res, b, { title: 'Management team', desc: `Heads of departments and managers at ${b.name}.`, path: '/team/management', crumbs, wide: true, inner: `${seo.crumbsHtml(crumbs)}${hero('Management', 'Management team', 'The people who lead each department.')}${teamNav('/team/management')}${demoNote(mg)}<div class="s-grid">${mg.map((m, i) => personCard(m, i < 4)).join('') || '<p>No managers are published yet.</p>'}</div>` });
}));

/** Profile body, shared by the public page and the admin preview. */
function profileHtml(m, b, related) {
  const links = Object.entries(m.links || {}).map(([k, v]) => `<a class="lg-btn alt" rel="noopener nofollow me" ${k === 'email' ? `href="mailto:${esc(v)}"` : `href="${esc(v)}" target="_blank"`}>${esc({ x: 'X', linkedin: 'LinkedIn', github: 'GitHub', youtube: 'YouTube' }[k] || k[0].toUpperCase() + k.slice(1))}</a>`).join('');
  const li = (a) => `<ul class="s-list">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const crumbs = [['Home', '/'], ['Our Team', '/team'], [m.name, `/team/${m.slug}`]];
  return `${seo.crumbsHtml(crumbs)}
${m.is_demo ? '<p class="s-demo-banner" role="note"><b>Demo profile.</b> This is fictional sample content and not a real employee.</p>' : ''}
<section class="s-prof s-rise" ${m.cover_url ? `style="--cover:url('${esc(m.cover_url)}')"` : ''}>${m.cover_url ? `<img class="s-cover" src="${esc(m.cover_url)}" ${m.cover_w ? `width="${m.cover_w}" height="${m.cover_h}"` : ''} alt="${esc(m.cover_alt || `${m.name} cover image`)}">` : '<div class="s-cover s-cover-gr" aria-hidden="true"></div>'}
<div class="s-prof-in">${m.photo_url ? `<img class="s-prof-photo" src="${esc(m.photo_url)}" ${m.photo_w ? `width="${m.photo_w}" height="${m.photo_h}"` : ''} alt="${esc(m.photo_alt || m.name)}" fetchpriority="high">` : `<div class="s-ph s-ph-lg" aria-hidden="true">${esc(initials(m.name))}</div>`}
<div class="s-prof-txt"><span class="pill">${m.is_founder ? 'Founder' : dep(m)}</span><h1>${esc(m.name)}</h1><p class="s-role">${esc(m.title)}</p>${m.intro ? `<p class="s-intro">${esc(m.intro)}</p>` : ''}<div class="s-links">${links}</div>${m.joined_on ? `<p class="s-meta">With ${esc(b.name)} since ${esc(fmtDate(m.joined_on))}</p>` : ''}</div></div></section>
${m.bio ? `<section><h2>About ${esc(m.name.split(' ')[0])}</h2><p>${esc(m.bio)}</p></section>` : ''}
${m.experience.length ? `<section><h2>Journey</h2><ol class="s-tl">${m.experience.map((e) => `<li><b>${esc(e.role)}</b><span>${esc(e.org)}</span><small>${esc(e.period)}</small></li>`).join('')}</ol></section>` : ''}
${m.responsibilities.length ? `<section><h2>Responsibilities</h2>${li(m.responsibilities)}</section>` : ''}
${m.skills.length ? `<section><h2>Skills</h2><p class="s-tags">${m.skills.map((x) => `<span>${esc(x)}</span>`).join('')}</p></section>` : ''}
${m.projects.length ? `<section><h2>Featured projects</h2><div class="s-grid">${m.projects.map((p) => `<div class="s-card"><b>${esc(p.name)}</b><span>${esc(p.text)}</span>${/^https:\/\//.test(p.url) ? `<a href="${esc(p.url)}" rel="noopener nofollow" target="_blank">Visit</a>` : ''}</div>`).join('')}</div></section>` : ''}
${m.achievements.length ? `<section><h2>Achievements</h2>${li(m.achievements)}</section>` : ''}
${related && related.length ? `<section><h2>Also in ${dep(m)}</h2><div class="s-grid">${related.map((x) => personCard(x)).join('')}</div></section>` : ''}`;
}
async function profile(res, b, m, canonicalPath) {
  const related = (await team.list({ publishedOnly: true, department: m.department || '', per: 8 })).rows.filter((x) => x.slug !== m.slug).slice(0, 4);
  const crumbs = [['Home', '/'], ['Our Team', '/team'], [m.name, `/team/${m.slug}`]];
  // Person schema only for real, published people. Demo profiles are noindex and carry no Person markup.
  const ld = m.is_demo ? [] : [{ '@context': 'https://schema.org', '@type': 'Person', name: m.name, jobTitle: m.title, url: base() + `/team/${m.slug}`, image: m.photo_url ? seo.abs(m.photo_url) : undefined, worksFor: { '@type': 'Organization', name: b.name }, sameAs: Object.values(m.links || {}).filter((u) => /^https:\/\//.test(u)) }];
  await send(res, b, { title: `${m.name}, ${m.title}`, desc: seo.clip(m.intro || m.bio || `${m.name} is ${m.title} at ${b.name}.`, 155), path: canonicalPath || `/team/${m.slug}`, canonical: `${base()}/team/${m.slug}`, crumbs, image: m.photo_url || undefined, ogType: 'profile', robots: m.is_demo ? 'noindex, follow' : undefined, ld, wide: true, inner: profileHtml(m, b, related) });
}
router.get('/team/founder', wrap(async (_req, res) => {
  const b = await brand.get(); const m = (await team.list({ publishedOnly: true, per: 5 })).rows.find((x) => x.is_founder);
  if (!m) return notFound(res, b, 'Founder profile', ['/team', 'See the team']); return profile(res, b, await team.get(m.slug, true), '/team/founder');
}));
router.get('/team/co-founder', wrap(async (_req, res) => {
  const b = await brand.get(); const m = (await team.list({ publishedOnly: true, per: 200 })).rows.find((x) => /co-?founder/i.test(x.title));
  if (!m) return notFound(res, b, 'Co-founder profile', ['/team', 'See the team']); return profile(res, b, await team.get(m.slug, true), '/team/co-founder');
}));
router.get('/team/:slug', wrap(async (req, res) => {
  const b = await brand.get(); const m = await team.get(String(req.params.slug).slice(0, 90), true);
  if (!m) return notFound(res, b, 'Team member', ['/team', 'See the team']); return profile(res, b, m);
}));

// ---- blog ----
const postCard = (p) => `<a class="s-card s-post s-rise" href="/blog/${esc(p.slug)}">${p.cover_url ? `<img src="${esc(p.cover_url)}" alt="${esc(p.cover_alt || p.title)}" loading="lazy" decoding="async" width="640" height="360">` : ''}<small>${esc(p.cat_name || 'Blog')} &middot; ${esc(fmtDate(p.published_at))}</small><b>${esc(p.title)}</b><span>${esc(p.excerpt || '')}</span></a>`;
const catNav = (cats, cur) => `<nav class="s-chips" aria-label="Blog categories"><a href="/blog" class="${cur ? '' : 'on'}">All posts</a>${cats.filter((c) => c.posts > 0 || c.slug === cur).map((c) => `<a href="/blog/category/${esc(c.slug)}" class="${cur === c.slug ? 'on' : ''}">${esc(c.name)} (${c.posts})</a>`).join('')}</nav>`;
async function blogIndex(req, res, catSlug) {
  const b = await brand.get(); const cat = catSlug ? await blog.category(catSlug) : null;
  if (catSlug && !cat) return notFound(res, b, 'Category', ['/blog', 'Read the blog']);
  const pg = Math.max(1, parseInt(req.query.page, 10) || 1); const r = await blog.listPublic({ page: pg, per: 9, category: catSlug }); const cats = await blog.categories();
  const path = catSlug ? `/blog/category/${catSlug}` : '/blog';
  const crumbs = [['Home', '/'], ['Blog', '/blog'], ...(cat ? [[cat.name, path]] : [])];
  await send(res, b, { title: cat ? `${cat.name} - Blog` : 'Blog', desc: cat ? (cat.description || `${cat.name} posts from ${b.name}.`) : `Guides, product news and security tips from ${b.name}.`, path, crumbs, wide: true, ldType: 'CollectionPage', robots: pg > 1 ? 'noindex, follow' : undefined, inner:
    `${seo.crumbsHtml(crumbs)}${hero('Blog', cat ? cat.name : `${b.name} blog`, cat ? (cat.description || '') : 'Guides on selling, payouts and security, plus product news.')}${catNav(cats, catSlug)}
<div class="s-grid">${r.rows.map(postCard).join('') || '<p>No posts yet.</p>'}</div>${r.pages > 1 ? `<div class="s-pager">${pg > 1 ? `<a href="${path}?page=${pg - 1}">&larr; Newer</a>` : ''}<span>${pg} / ${r.pages}</span>${pg < r.pages ? `<a href="${path}?page=${pg + 1}">Older &rarr;</a>` : ''}</div>` : ''}` });
}
router.get('/blog', wrap((req, res) => blogIndex(req, res, null)));
router.get('/blog/category/:slug', wrap((req, res) => blogIndex(req, res, String(req.params.slug).slice(0, 80))));
/** Article body, shared with the admin preview. */
function postHtml(p, b, rel) {
  const crumbs = [['Home', '/'], ['Blog', '/blog'], [p.title, `/blog/${p.slug}`]];
  return `${seo.crumbsHtml(crumbs)}<article class="s-post-full s-rise" itemscope itemtype="https://schema.org/BlogPosting"><header><span class="pill">${esc(p.cat_name || 'Blog')}</span><h1 itemprop="headline">${esc(p.title)}</h1>
<p class="s-meta">${p.published_at ? `<time datetime="${new Date(p.published_at).toISOString()}">${esc(fmtDate(p.published_at))}</time>` : 'Draft'} &middot; ${blog.readMin(p.body)} min read &middot; By the ${esc(b.name)} team</p></header>
${p.cover_url ? `<img class="s-post-cover" src="${esc(p.cover_url)}" alt="${esc(p.cover_alt || p.title)}" width="1200" height="630" fetchpriority="high">` : ''}
<div class="s-article">${renderBody(p.body, b.name)}</div>${p.tags.length ? `<p class="s-tags">${p.tags.map((t) => `<span>#${esc(t)}</span>`).join('')}</p>` : ''}</article>
${rel && rel.length ? `<section><h2>Keep reading</h2><div class="s-grid">${rel.map(postCard).join('')}</div></section>` : ''}`;
}
router.get('/blog/:slug', wrap(async (req, res) => {
  const b = await brand.get(); const p = await blog.getPublic(String(req.params.slug).slice(0, 90));
  if (!p) return notFound(res, b, 'Post', ['/blog', 'Read the blog']);
  const url = `${base()}/blog/${p.slug}`; const crumbs = [['Home', '/'], ['Blog', '/blog'], [p.title, `/blog/${p.slug}`]];
  const art = { '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description: p.meta_description || p.excerpt || '', image: p.cover_url ? [seo.abs(p.cover_url)] : [seo.abs(b.ogImage)], datePublished: new Date(p.published_at).toISOString(), dateModified: new Date(p.updated_at).toISOString(), mainEntityOfPage: url, author: { '@type': 'Organization', name: b.name, url: base() + '/' }, publisher: { '@type': 'Organization', name: b.name, logo: { '@type': 'ImageObject', url: seo.abs(b.logo) } }, ...(p.tags.length ? { keywords: p.tags.join(', ') } : {}) };
  await send(res, b, { title: p.meta_title || p.title, desc: p.meta_description || p.excerpt || '', keywords: p.keywords, path: `/blog/${p.slug}`, canonical: p.canonical_url || undefined, crumbs, image: p.cover_url || undefined, ogType: 'article', published: p.published_at, modified: p.updated_at, ldType: 'WebPage', ld: [art], inner: postHtml(p, b, await blog.related(p)) });
}));

module.exports = router;
module.exports.profileHtml = profileHtml; module.exports.postHtml = postHtml;
