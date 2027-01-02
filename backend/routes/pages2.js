'use strict';
// Release 1.9 public pages. Mounted BEFORE pages.js so these paths win over the generic /:name resolver.
const router = require('express').Router();
const db = require('../db');
const brand = require('../services/brand');
const team = require('../services/team');
const hub = require('../services/contentHub');
const lib = require('../services/sectionLibrary');
const giftStore = require('../services/giftStore');
const config = require('../../config');
const media = require('../services/media');
const { page, esc, warm } = require('../services/siteShell');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const base = () => String(config.websiteUrl || '').replace(/\/+$/, '');
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const site = (t, b) => String(t).replace(/\{SITE\}/g, b.name);
const send = async (res, b, o) => { await warm(); res.set('Cache-Control', 'public, max-age=120').type('html').send(page({ b, ...o, canonical: o.path && base() ? base() + o.path : undefined })); };
const notFound = async (res, b, what) => { await warm(); res.status(404).type('html').send(page({ b, title: 'Page not found', inner: `<h1>${esc(what)} not found</h1><p><a href="/site-map">Browse every page</a></p>` })); };
const hero = (pill, h1, p) => `<div class="s-hero s-rise"><span class="pill">${esc(pill)}</span><h1>${esc(h1)}</h1><p>${esc(p)}</p></div>`;
const faqLd = (qa) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const qaHtml = (qa) => qa.map(([q, a], i) => `<details class="s-qa" ${i === 0 ? 'open' : ''}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
const pager = (base0, page0, pages, extra = '') => (pages < 2 ? '' : `<div class="s-pager">${page0 > 1 ? `<a href="${base0}?page=${page0 - 1}${extra}">&larr; Prev</a>` : ''}<span>${page0} / ${pages}</span>${page0 < pages ? `<a href="${base0}?page=${page0 + 1}${extra}">Next &rarr;</a>` : ''}</div>`);
const initials = (n) => String(n).split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

// ---- brands (cached 2 min; admin edits show up quickly) ----
let bc = { at: 0, rows: [], denoms: [] };
async function brands() {
  if (Date.now() - bc.at < 120000) return bc;
  const rows = (await db.query('SELECT slug,name,category,description,image_path,image_ext,custom_enabled,custom_min,custom_max FROM gift_brands WHERE active ORDER BY name')).rows;
  bc = { at: Date.now(), rows, denoms: await giftStore.getDenoms() }; return bc;
}
const img = (r) => giftStore.imageUrl(r);

// ---- about ----
router.get('/about', wrap(async (_req, res) => {
  const b = await brand.get(); const f = await team.get('tanay-sardar', true);
  await send(res, b, { title: `About ${b.name}`, desc: `${b.name} is a marketplace to sell authorised cloud-related services and withdraw to Bank, UPI or Gift Card. Made in India, presented by Clickdev Inc.`, path: '/about', inner:
    `${hero('About us', `About ${b.name}`, 'A marketplace for authorised cloud-related services, built in India for sellers who want fast, safe and transparent payouts.')}
<div class="s-stat s-rise"><div><b>3</b>payout methods: Bank, UPI, Gift Card</div><div><b>${(await brands()).rows.length}+</b>gift card brands</div><div><b>24/7</b>live chat, AI assistant and bots</div><div><b>0</b>passwords or OTPs ever requested</div></div>
<h2>What we do</h2><p>You submit a screenshot of an authorised service, you see your price instantly, and once the listing is approved the amount is credited to your wallet. From the wallet you can withdraw to a bank account, a UPI ID or a gift card from hundreds of brands.</p>
<h2>How we work</h2><p>Every payout is confirmed before it is shown as successful. If something fails, the amount goes back to your wallet exactly once. Gift codes and payout details are stored encrypted, and we never ask for a password, an OTP or a private key.</p>
<h2>Who is behind it</h2><p>${esc(b.name)} is made in India and presented by <b>Clickdev Inc.</b></p>
${f ? `<div class="s-cta-box s-rise"><div><b>Founder and CEO</b><br>${esc(f.name)}</div><a class="lg-btn" href="/team/${esc(f.slug)}">Meet the founder</a></div>` : ''}
<div class="s-cta-box s-rise"><div><b>Questions?</b><br>Chat with us. You do not need an account.</div><a class="lg-btn" href="/live-chat" data-open-chat="live">Open live chat</a></div>` });
}));

// ---- team ----
router.get('/team', wrap(async (req, res) => {
  const b = await brand.get(); const pg = Math.max(1, parseInt(req.query.page, 10) || 1); const dep = String(req.query.department || '').slice(0, 80);
  const r = await team.list({ publishedOnly: true, department: dep, page: pg, per: 48, q: String(req.query.q || '').slice(0, 60) });
  const pages = Math.max(1, Math.ceil(r.total / 48)); const dq = dep ? `&department=${encodeURIComponent(dep)}` : '';
  const card = (m) => `<a class="s-card s-rise" href="/team/${esc(m.slug)}">${m.photo_url ? `<img class="s-photo" src="${esc(m.photo_url)}" width="${m.photo_w || ''}" height="${m.photo_h || ''}" alt="${esc(m.name)}" loading="lazy" style="max-width:100%;height:auto">` : `<div class="s-ph">${esc(initials(m.name))}</div>`}<b>${esc(m.name)}</b><span>${esc(m.title)}</span>${m.department ? `<em>${esc(m.department)}</em>` : ''}</a>`;
  await send(res, b, { title: 'Our team', desc: `Meet the people behind ${b.name}: founder, leadership and departments.`, path: '/team', wide: true, inner:
    `${hero('Our team', 'The people behind ' + b.name, 'Founder, leadership and teams. Every person has their own page.')}
<input class="s-search" type="search" data-filter=".s-card" placeholder="Search this page by name or role" aria-label="Search team">
<div class="s-chips"><a href="/team" class="${dep ? '' : 'on'}">All</a>${r.departments.map((d) => `<a href="/team?department=${encodeURIComponent(d.department)}" class="${dep === d.department ? 'on' : ''}">${esc(d.department || 'Other')} (${d.n})</a>`).join('')}</div>
<div class="s-grid">${r.rows.map(card).join('') || '<p>No team members are published yet.</p>'}</div>${pager('/team', pg, pages, dq)}` });
}));
router.get('/team/:slug/biography.txt', wrap(async (req, res) => {
  const m = await team.get(String(req.params.slug).slice(0, 90), true); if (!m || !m.is_founder) return res.status(404).type('text').send('Not found');
  const exec = require('../services/executive');
  res.set('Content-Disposition', `attachment; filename="${String(m.slug).replace(/[^a-z0-9-]/gi, '')}-biography.txt"`).type('text/plain; charset=utf-8').send(exec.biographyText(m, exec.stats({})));
}));
router.get('/team/:slug', wrap(async (req, res) => {
  const b = await brand.get(); const m = await team.get(String(req.params.slug).slice(0, 90), true);
  if (!m) return notFound(res, b, 'Team member');
  const links = Object.entries(m.links || {}).map(([k, v]) => `<a class="lg-btn alt" rel="noopener nofollow" ${k === 'email' ? `href="mailto:${esc(v)}"` : `href="${esc(v)}" target="_blank"`}>${esc(k === 'x' ? 'X' : k[0].toUpperCase() + k.slice(1))}</a>`).join(' ');
  const same = (await team.list({ publishedOnly: true, department: m.department || '', per: 7 })).rows.filter((x) => x.slug !== m.slug).slice(0, 6);
  await send(res, b, { title: `${m.name}, ${m.title}`, desc: `${m.name} is ${m.title} at ${b.name}.`, path: `/team/${m.slug}`, ld: { '@context': 'https://schema.org', '@type': 'Person', name: m.name, jobTitle: m.title, worksFor: { '@type': 'Organization', name: b.name } }, inner:
    `<p class="meta"><a href="/team">&larr; All team members</a></p>
<div class="s-profile s-rise">${m.photo_url ? `<img src="${esc(m.photo_url)}" width="${m.photo_w || ''}" height="${m.photo_h || ''}" alt="${esc(m.name)}">` : `<div class="s-ph">${esc(initials(m.name))}</div>`}
<div><span class="pill" style="background:#ecfdf5;color:#047857;padding:4px 12px;border-radius:999px;font-weight:700;font-size:.8rem">${m.is_founder ? 'Founder' : esc(m.department || 'Team')}</span><h1 style="margin-top:10px">${esc(m.name)}</h1><p style="font-size:1.1rem;color:#047857;font-weight:700">${esc(m.title)}</p>${m.department && !m.is_founder ? `<p>Department: <a href="/team?department=${encodeURIComponent(m.department)}">${esc(m.department)}</a></p>` : ''}${m.bio ? `<p>${esc(m.bio)}</p>` : ''}<p>${links}</p></div></div>
${same.length ? `<h2>Also in ${esc(m.department || 'the team')}</h2><div class="s-grid">${same.map((x) => `<a class="s-card" href="/team/${esc(x.slug)}"><b>${esc(x.name)}</b><span>${esc(x.title)}</span></a>`).join('')}</div>` : ''}` });
}));

// ---- help center: every guide section has its own page ----
router.get('/help-center', wrap(async (_req, res) => {
  const b = await brand.get();
  await send(res, b, { title: 'Help center', desc: `${lib.total().toLocaleString('en-IN')} short answers about selling, wallet, withdrawals, gift cards and safety on ${b.name}.`, path: '/help-center', wide: true, inner:
    `${hero('Help center', 'How can we help?', `${lib.total().toLocaleString('en-IN')} short answers in ${lib.TOPICS.length} topics. Cannot find yours? Chat with a person, no login needed.`)}
<input class="s-search" type="search" data-filter=".s-card" placeholder="Search topics" aria-label="Search topics">
<div class="s-grid">${lib.TOPICS.map((t) => `<a class="s-card s-rise" href="/help-center/${esc(t.slug)}"><b>${esc(t.name)}</b><span>${esc(t.intro)}</span><em>${t.facts.length * lib.FORMATS.length} answers</em></a>`).join('')}</div>
<div class="s-cta-box s-rise"><div><b>Still stuck?</b><br>Our team answers on live chat. You do not need an account.</div><a class="lg-btn" href="/live-chat" data-open-chat="live">Start live chat</a></div>
<p><a href="/glossary">Glossary</a> &middot; <a href="/safety-tips">Safety tips</a> &middot; <a href="/gift-cards">Gift card brands</a></p>` });
}));
router.get('/help-center/:topic', wrap(async (req, res) => {
  const b = await brand.get(); const t = lib.find(req.params.topic); if (!t) return notFound(res, b, 'Topic');
  const sec = lib.sectionsFor(t);
  await send(res, b, { title: `${t.name} help`, desc: `${t.intro} ${sec.length} answers.`, path: `/help-center/${t.slug}`, inner:
    `<p class="meta"><a href="/help-center">Help center</a></p><h1>${esc(t.name)}</h1><p class="lead">${esc(t.intro)}</p><input class="s-search" type="search" data-filter=".s-row" placeholder="Search this topic">
<div class="s-list">${sec.map((x) => `<a class="s-card s-row" href="/help-center/${t.slug}/${x.n}"><b>${esc(site(x.title, b))}</b></a>`).join('')}</div>` });
}));
router.get('/help-center/:topic/:n', wrap(async (req, res) => {
  const b = await brand.get(); const t = lib.find(req.params.topic); const n = parseInt(req.params.n, 10);
  const sec = t ? lib.sectionsFor(t) : []; const x = sec.find((s) => s.n === n);
  if (!x) return notFound(res, b, 'Answer');
  const rel = sec.filter((s) => s.n !== n && s.n % 7 === n % 7).slice(0, 5);
  await send(res, b, { title: site(x.title, b), desc: site(x.body, b).slice(0, 155), path: `/help-center/${t.slug}/${n}`, ld: faqLd([[site(x.title, b), site(x.body, b)]]), inner:
    `<p class="meta"><a href="/help-center">Help center</a> &rsaquo; <a href="/help-center/${t.slug}">${esc(t.name)}</a></p><article class="s-rise in"><h1>${esc(site(x.title, b))}</h1><p style="font-size:1.1rem">${esc(site(x.body, b))}</p></article>
${rel.length ? `<h2>Related answers</h2><div class="s-list">${rel.map((r) => `<a class="s-card" href="/help-center/${t.slug}/${r.n}"><b>${esc(site(r.title, b))}</b></a>`).join('')}</div>` : ''}
<div class="s-cta-box"><div><b>Was this not what you needed?</b><br>Ask us directly on live chat.</div><a class="lg-btn" href="/live-chat" data-open-chat="live">Chat now</a></div>
<nav class="ex-nav">${n > 1 ? `<a href="/help-center/${t.slug}/${n - 1}">&larr; Previous</a>` : '<span></span>'}${n < sec.length ? `<a href="/help-center/${t.slug}/${n + 1}">Next &rarr;</a>` : '<span></span>'}</nav>` });
}));

// ---- gift card brand pages ----
router.get('/gift-cards', wrap(async (req, res) => {
  const b = await brand.get(); const { rows } = await brands(); const cat = String(req.query.cat || '').slice(0, 40); const pg = Math.max(1, parseInt(req.query.page, 10) || 1);
  const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))].sort(); const list = rows.filter((r) => !cat || r.category === cat); const pages = Math.max(1, Math.ceil(list.length / 60));
  await send(res, b, { title: 'Gift card brands', desc: `${rows.length} gift card brands on ${b.name}. Pick a brand, choose an amount and pay from your wallet.`, path: '/gift-cards', wide: true, inner:
    `${hero('Gift cards', `${rows.length} gift card brands`, 'Fixed amounts from \u20B9500 to \u20B950,000 and, for many brands, a custom amount. Pay from your wallet.')}
<input class="s-search" type="search" data-filter=".s-card" placeholder="Search brands on this page" aria-label="Search brands">
<div class="s-chips"><a href="/gift-cards" class="${cat ? '' : 'on'}">All</a>${cats.map((c) => `<a href="/gift-cards?cat=${encodeURIComponent(c)}" class="${cat === c ? 'on' : ''}">${esc(c)}</a>`).join('')}</div>
<div class="s-grid" style="grid-template-columns:repeat(auto-fill,minmax(250px,1fr))">${list.slice((pg - 1) * 60, pg * 60).map((r) => `<a class="s-card s-rise" href="/gift-cards/${esc(r.slug)}"><img class="s-photo" src="${esc(img(r))}" width="1200" height="400" alt="${esc(r.name)} gift card" loading="lazy" style="width:100%;border-radius:12px"><b>${esc(r.name)}</b><span>${esc(r.category || '')}</span></a>`).join('')}</div>${pager('/gift-cards', pg, pages, cat ? `&cat=${encodeURIComponent(cat)}` : '')}` });
}));
router.get('/gift-cards/:slug', wrap(async (req, res) => {
  const b = await brand.get(); const { rows, denoms } = await brands(); const r = rows.find((x) => x.slug === req.params.slug); if (!r) return notFound(res, b, 'Brand');
  const qa = hub.brandFaq(r, b.name, denoms); const sim = rows.filter((x) => x.category === r.category && x.slug !== r.slug).slice(0, 6);
  await send(res, b, { title: `${r.name} gift card`, desc: `Buy a ${r.name} gift card with your ${b.name} wallet. Amounts ${denoms.slice(0, 3).map(hub.inr).join(', ')} and more.`, path: `/gift-cards/${r.slug}`, ld: faqLd(qa), inner:
    `<p class="meta"><a href="/gift-cards">Gift cards</a> &rsaquo; ${r.category ? `<a href="/gift-cards?cat=${encodeURIComponent(r.category)}">${esc(r.category)}</a>` : ''}</p>
<h1>${esc(r.name)} gift card</h1><div class="s-brandhero s-rise"><img src="${esc(img(r))}" width="1200" height="400" alt="${esc(r.name)} gift card"></div>
${r.description ? `<p class="lead">${esc(r.description)}</p>` : ''}<h2>Choose an amount</h2><div class="s-amts">${denoms.map((d) => `<a href="/gift-cards/${r.slug}/${d}">${hub.inr(d)}</a>`).join('')}${r.custom_enabled ? `<a href="/app#/giftwd">Custom ${hub.inr(r.custom_min)} - ${hub.inr(r.custom_max)}</a>` : ''}</div>
<div class="s-cta-box"><div><b>Ready to buy?</b><br>Log in and pay from your wallet. The price is shown before you confirm.</div><a class="lg-btn" href="/app#/giftwd">Buy ${esc(r.name)}</a></div>
<h2>Questions about ${esc(r.name)}</h2>${qaHtml(qa)}${sim.length ? `<h2>More in ${esc(r.category)}</h2><div class="s-grid">${sim.map((x) => `<a class="s-card" href="/gift-cards/${esc(x.slug)}"><b>${esc(x.name)}</b></a>`).join('')}</div>` : ''}` });
}));
router.get('/gift-cards/:slug/:amount', wrap(async (req, res) => {
  const b = await brand.get(); const { rows, denoms } = await brands(); const r = rows.find((x) => x.slug === req.params.slug); const amt = parseInt(req.params.amount, 10);
  if (!r || !denoms.includes(amt)) return notFound(res, b, 'Gift card');
  const qa = hub.denomFaq(r, amt, b.name); const m = hub.inr(amt);
  await send(res, b, { title: `${m} ${r.name} gift card`, desc: `Get a ${m} ${r.name} gift card using your ${b.name} wallet.`, path: `/gift-cards/${r.slug}/${amt}`, ld: faqLd(qa), inner:
    `<p class="meta"><a href="/gift-cards">Gift cards</a> &rsaquo; <a href="/gift-cards/${r.slug}">${esc(r.name)}</a></p><h1>${esc(m)} ${esc(r.name)} gift card</h1><div class="s-brandhero"><img src="${esc(img(r))}" width="1200" height="400" alt="${esc(r.name)} gift card"></div>
<div class="s-cta-box"><div><b>${esc(m)} ${esc(r.name)}</b><br>Paid from your wallet. Code appears in your account.</div><a class="lg-btn" href="/app#/giftwd">Buy now</a></div>
<h2>Other amounts</h2><div class="s-amts">${denoms.filter((d) => d !== amt).map((d) => `<a href="/gift-cards/${r.slug}/${d}">${hub.inr(d)}</a>`).join('')}</div><h2>Good to know</h2>${qaHtml(qa)}` });
}));

// ---- glossary, safety, changelog ----
router.get('/glossary', wrap(async (_req, res) => {
  const b = await brand.get();
  await send(res, b, { title: 'Glossary', desc: `Plain-language meaning of ${hub.GLOSSARY.length} terms used on ${b.name}.`, path: '/glossary', inner: `<h1>Glossary</h1><p class="lead">Short definitions of the words you will meet on the site.</p><input class="s-search" data-filter=".s-row" type="search" placeholder="Search terms"><div class="s-list">${hub.GLOSSARY.map(([t, d]) => `<a class="s-card s-row" href="/glossary/${slug(t)}"><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('')}</div>` });
}));
router.get('/glossary/:term', wrap(async (req, res) => {
  const b = await brand.get(); const e = hub.GLOSSARY.find(([t]) => slug(t) === req.params.term); if (!e) return notFound(res, b, 'Term');
  await send(res, b, { title: `${e[0]} meaning`, desc: e[1], path: `/glossary/${slug(e[0])}`, inner: `<p class="meta"><a href="/glossary">Glossary</a></p><article class="s-rise in"><h1>${esc(e[0])}</h1><p style="font-size:1.15rem">${esc(e[1])}</p></article><p><a href="/help-center">Browse the help center</a></p>` });
}));
router.get('/safety-tips', wrap(async (_req, res) => { const b = await brand.get(); await send(res, b, { title: 'Safety tips', desc: `${hub.SAFETY.length} ways to keep your ${b.name} account and payouts safe.`, path: '/safety-tips', inner: `${hero('Stay safe', 'Safety tips', 'Simple habits that stop most scams.')}${hub.SAFETY.map(([t, d], i) => `<div class="s-card s-rise" style="margin:10px 0"><b>${i + 1}. ${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}` }); }));
router.get('/changelog', wrap(async (_req, res) => { const b = await brand.get(); await send(res, b, { title: 'What is new', desc: `Latest changes to ${b.name}.`, path: '/changelog', inner: `<h1>What is new</h1>${hub.CHANGELOG.map(([v, l]) => `<h2>${esc(v)}</h2><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}` }); }));

// ---- live chat page, status, site map ----
router.get('/live-chat', wrap(async (_req, res) => {
  const b = await brand.get(); const st = await require('../services/liveChat').publicState();
  await send(res, b, { title: 'Live chat', desc: `Chat with ${b.name} support. No login needed.`, path: '/live-chat', inner: `${hero('Support', 'Live chat, no login needed', 'Type your question and a person will reply. Your chat stays on this device.')}<div class="s-cta-box"><div><b>${st.enabled ? 'Chat is open' : 'Chat is switched off right now'}</b><br>${esc(st.offline || '')}</div>${st.enabled ? '<a class="lg-btn" href="#" data-open-chat="live">Open chat</a>' : ''}</div>${st.whatsapp ? `<p><a class="lg-btn alt" href="${esc(st.whatsapp)}" target="_blank" rel="noopener">Chat on WhatsApp</a></p>` : ''}<p>You can also use the <a href="/help-center">help center</a> or the <a href="/contact">contact page</a>.</p>` });
}));
router.get('/status', wrap(async (_req, res) => {
  const b = await brand.get(); let dbOk = true; try { await db.query('SELECT 1'); } catch { dbOk = false; }
  const fb = require('../services/firebase').publicConfig(); const live = await require('../services/liveChat').publicState();
  const row = (n, ok, note) => `<div class="s-card" style="margin:8px 0;flex-direction:row;justify-content:space-between"><b>${esc(n)}</b><span class="${ok ? 's-ok' : 's-bad'}">${ok ? 'Operational' : esc(note || 'Not available')}</span></div>`;
  res.set('Cache-Control', 'no-store'); await warm();
  res.type('html').send(page({ b, title: 'System status', desc: `Live status of ${b.name}.`, path: '/status', inner: `${hero('Status', 'System status', 'Checked each time you open this page.')}${row('Website', true)}${row('Database', dbOk)}${row('Sign-in service', !!fb.enabled, 'Not set up')}${row('Live chat', live.enabled, 'Switched off')}<p class="meta">Checked ${new Date().toUTCString()}</p>` }));
}));
router.get('/site-map', wrap(async (_req, res) => {
  const b = await brand.get(); const t = (await team.list({ publishedOnly: true, per: 1 })).total; const br = (await brands()).rows.length;
  const L = (h, t2) => `<a class="s-card" href="${h}"><b>${esc(t2)}</b></a>`;
  await send(res, b, { title: 'Site map', desc: `Every section of ${b.name}.`, path: '/site-map', inner: `<h1>Site map</h1><div class="s-grid">${[['/', 'Home'], ['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/features', 'Features'], ['/about', 'About'], [`/team`, `Team (${t})`], ['/help-center', `Help center (${lib.total().toLocaleString('en-IN')} answers)`], ['/gift-cards', `Gift cards (${br} brands)`], ['/glossary', `Glossary (${hub.GLOSSARY.length})`], ['/safety-tips', 'Safety tips'], ['/explore', 'Guides'], ['/blog', 'Blog'], ['/winners', 'Winners'], ['/legal', 'Legal'], ['/status', 'Status'], ['/changelog', 'What is new'], ['/live-chat', 'Live chat'], ['/contact', 'Contact']].map(([h, x]) => L(h, x)).join('')}</div>` });
}));

// ---- sitemap.xml additions are merged by pages.js through this helper ----
router.urlsForSitemap = async () => {
  const u = [['/about', 0.6], ['/team', 0.6], ['/help-center', 0.7], ['/gift-cards', 0.8], ['/glossary', 0.5], ['/safety-tips', 0.5], ['/changelog', 0.3], ['/live-chat', 0.4], ['/site-map', 0.3]];
  const { rows, denoms } = await brands();
  rows.forEach((r) => { u.push([`/gift-cards/${r.slug}`, 0.6]); denoms.forEach((d) => u.push([`/gift-cards/${r.slug}/${d}`, 0.4])); });
  lib.TOPICS.forEach((t) => { u.push([`/help-center/${t.slug}`, 0.5]); lib.sectionsFor(t).forEach((s) => u.push([`/help-center/${t.slug}/${s.n}`, 0.3])); });
  hub.GLOSSARY.forEach(([t]) => u.push([`/glossary/${slug(t)}`, 0.3]));
  (await team.list({ publishedOnly: true, per: 1000 })).rows.forEach((m) => u.push([`/team/${m.slug}`, 0.4]));
  return u;
};
module.exports = router;
