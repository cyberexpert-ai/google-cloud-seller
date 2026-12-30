'use strict';
// Blog on top of cms_pages (kind = 'blog'): categories, tags, scheduled publishing, canonical override, cover with alt text.
const db = require('../db');
const media = require('./media');
const { AppError } = require('./wallet');

const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const LIVE = `p.kind='blog' AND p.status='published' AND p.published_at IS NOT NULL AND p.published_at <= now()`;
const COLS = `p.id,p.slug,p.title,p.excerpt,p.body,p.cover_path,p.cover_alt,p.meta_title,p.meta_description,p.keywords,p.canonical_url,p.status,p.featured,p.tags,p.published_at,p.updated_at,p.category_id,c.slug AS cat_slug,c.name AS cat_name`;
const shape = (r) => ({ ...r, cover_url: r.cover_path ? media.urlFor(r.cover_path) : null, tags: r.tags || [] });
const readMin = (t) => Math.max(1, Math.round(String(t || '').split(/\s+/).length / 200));

async function listPublic({ page = 1, per = 9, category = null, tag = null } = {}) {
  const w = [LIVE]; const p = [];
  if (category) { p.push(category); w.push(`c.slug=$${p.length}`); }
  if (tag) { p.push(tag); w.push(`$${p.length} = ANY(p.tags)`); }
  const where = w.join(' AND ');
  const total = Number((await db.query(`SELECT count(*) FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE ${where}`, p)).rows[0].count);
  const off = (Math.max(1, +page || 1) - 1) * per;
  const rows = (await db.query(`SELECT ${COLS} FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE ${where} ORDER BY p.featured DESC, p.published_at DESC LIMIT ${per} OFFSET ${off}`, p)).rows.map(shape);
  return { rows, total, pages: Math.max(1, Math.ceil(total / per)) };
}
async function getPublic(slug) {
  const r = (await db.query(`SELECT ${COLS} FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE ${LIVE} AND p.slug=$1`, [slug])).rows[0];
  return r ? shape(r) : null;
}
/** Preview: any status, used by the admin only (route is behind admin auth). */
async function getAny(id) {
  const r = (await db.query(`SELECT ${COLS} FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE p.kind='blog' AND p.id=$1`, [id])).rows[0];
  return r ? shape(r) : null;
}
async function related(post, n = 3) {
  return (await db.query(`SELECT ${COLS} FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE ${LIVE} AND p.id<>$1 ORDER BY (p.category_id IS NOT DISTINCT FROM $2) DESC, p.published_at DESC LIMIT ${n}`, [post.id, post.category_id])).rows.map(shape);
}
const categories = async () => (await db.query(`SELECT c.*, (SELECT count(*)::int FROM cms_pages p WHERE p.category_id=c.id AND ${LIVE}) posts FROM blog_categories c ORDER BY c.sort_order,c.name`)).rows;
const category = async (slug) => (await db.query('SELECT * FROM blog_categories WHERE slug=$1', [slug])).rows[0] || null;
async function adminList() {
  return (await db.query(`SELECT p.id,p.slug,p.title,p.excerpt,p.status,p.featured,p.tags,p.published_at,p.updated_at,p.category_id,c.name AS cat_name,(p.cover_path IS NOT NULL) has_cover, (p.status='published' AND p.published_at > now()) scheduled
    FROM cms_pages p LEFT JOIN blog_categories c ON c.id=p.category_id WHERE p.kind='blog' ORDER BY p.updated_at DESC LIMIT 500`)).rows;
}
const parseTags = (v) => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map((t) => slugify(t)).filter(Boolean))].slice(0, 12);

/** Create or update a blog post. file = uploaded cover (optional). */
async function save(id, b, file) {
  let cover = null;
  try {
    const title = String(b.title || '').trim(); const slug = slugify(b.slug || title);
    if (title.length < 3 || !slug) throw new AppError('Title is required', 400);
    const status = b.status === 'published' ? 'published' : 'draft';
    let at = null; if (b.published_at) { const d = new Date(b.published_at); if (!Number.isNaN(d.getTime())) at = d; }
    const canon = String(b.canonical_url || '').trim(); if (canon && !/^https:\/\/[^\s]+$/.test(canon)) throw new AppError('Canonical URL must start with https://', 400);
    const catId = parseInt(b.category_id, 10) || null;
    if (file) cover = media.acceptUpload(file, media.IMAGES, 5 * 1024 * 1024).name;
    const v = [slug, title.slice(0, 160), String(b.excerpt || '').slice(0, 400), String(b.body || '').slice(0, 200000), String(b.meta_title || '').slice(0, 70), String(b.meta_description || '').slice(0, 170),
      String(b.keywords || '').slice(0, 250), status, catId, parseTags(b.tags), canon || null, String(b.cover_alt || '').slice(0, 160) || null, b.featured === true || b.featured === 'true', at];
    let row;
    try {
      if (id) {
        const old = (await db.query(`SELECT cover_path,published_at,status FROM cms_pages WHERE id=$1 AND kind='blog'`, [id])).rows[0]; if (!old) throw new AppError('Not found', 404);
        row = (await db.query(`UPDATE cms_pages SET slug=$1,title=$2,excerpt=$3,body=$4,meta_title=$5,meta_description=$6,keywords=$7,status=$8,category_id=$9,tags=$10,canonical_url=$11,cover_alt=$12,featured=$13,
          published_at=CASE WHEN $8='published' THEN COALESCE($14, published_at, now()) ELSE published_at END, cover_path=COALESCE($15, cover_path), updated_at=now() WHERE id=$16 AND kind='blog' RETURNING id,cover_path`, [...v, cover, id])).rows[0];
        if (cover && old.cover_path) media.removeMedia(old.cover_path);
      } else {
        row = (await db.query(`INSERT INTO cms_pages(kind,slug,title,excerpt,body,meta_title,meta_description,keywords,status,category_id,tags,canonical_url,cover_alt,featured,published_at,cover_path)
          VALUES ('blog',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,CASE WHEN $8='published' THEN COALESCE($14, now()) END,$15) RETURNING id`, [...v, cover])).rows[0];
      }
    } catch (e) { if (e.code === '23505') throw new AppError('That slug is already used', 409); throw e; }
    return row.id;
  } catch (e) { if (file && !cover) media.discard(file); if (cover && e) { media.removeMedia(cover); } throw e; }
}
async function remove(id) { const r = (await db.query(`DELETE FROM cms_pages WHERE id=$1 AND kind='blog' RETURNING cover_path`, [id])).rows[0]; if (r && r.cover_path) media.removeMedia(r.cover_path); return !!r; }
async function saveCategory(id, b) {
  const name = String(b.name || '').trim().slice(0, 60); if (name.length < 2) throw new AppError('Category name is required', 400);
  const slug = slugify(b.slug || name); const d = String(b.description || '').trim().slice(0, 300) || null; const so = Math.max(0, Math.min(100000, parseInt(b.sort_order, 10) || 1000));
  try {
    if (id) { const r = (await db.query('UPDATE blog_categories SET name=$2,slug=$3,description=$4,sort_order=$5 WHERE id=$1 RETURNING *', [id, name, slug, d, so])).rows[0]; if (!r) throw new AppError('Not found', 404); return r; }
    return (await db.query('INSERT INTO blog_categories(name,slug,description,sort_order) VALUES ($1,$2,$3,$4) RETURNING *', [name, slug, d, so])).rows[0];
  } catch (e) { if (e.code === '23505') throw new AppError('That category already exists', 409); throw e; }
}
const removeCategory = async (id) => (await db.query('DELETE FROM blog_categories WHERE id=$1', [id])).rowCount > 0;

const POSTS = [
  ['how-zovo-seller-works', 'How ZOVO Seller works', 'guides', 'A short tour of the seller journey: create an account, submit a listing, get a price, and withdraw.',
    '## The short version\nYou create an account, choose a category and submit one screenshot with a few details. The price is shown before you submit. When the team approves the listing, the amount is added to your wallet.\n\n## From wallet to money\nFrom the wallet you can withdraw to a bank account, a UPI ID or a gift card. Each method has its own step-by-step screens, and fees are shown before you confirm.\n\n## What we never ask for\nThe sell form has no password, OTP or key fields. If anyone asks you for those in the name of {{SITE}}, do not share them and contact support.\n\n## Where to look next\n- How it works page for the full journey\n- Pricing page for fees\n- Help center for short answers'],
  ['how-to-sell-authorised-services', 'How to sell authorised services on ZOVO Seller', 'guides', 'What you can sell, what you need before you start, and the mistakes that delay a review.',
    '## Only authorised services\nYou can submit services in the categories the team has opened. Each category shows its starting price. Anything that is not authorised for resale is not accepted.\n\n## Before you start\n- A clear screenshot where the details are readable.\n- The name and contact details you want on the listing.\n- A payout method you can add later: bank, UPI or gift card.\n\n## Common reasons for delay\n- Blurry or cropped screenshots.\n- Details that do not match the screenshot.\n- Submitting the same item twice.\n\n## After you submit\nYou can follow the status of the listing from your dashboard. Most reviews finish within a day, but timing is not guaranteed.'],
  ['upi-withdrawal-guide', 'UPI withdrawal guide', 'payouts', 'How to add a UPI ID, choose an amount and follow your withdrawal to confirmation.',
    '## Add your UPI ID\nOpen Payout methods and choose Add UPI. Enter the ID in one step and confirm it. The ID is stored encrypted and shown masked afterwards.\n\n## Withdraw\nChoose an amount, pick UPI, and review the preview. It shows the fee and any tax before you press Withdraw. A confirmation dialog appears so a stray tap does not move money.\n\n## When is it successful?\nA withdrawal is marked successful only after the payment is confirmed. If a payment fails, the amount returns to your wallet once.\n\n## Tips\n- Check the UPI ID spelling before confirming.\n- Keep the withdrawal reference in case you need to contact support.'],
  ['gift-card-payout-guide', 'Gift card payout guide', 'payouts', 'Choose a brand, pick a value and receive your code safely.',
    '## Pick a brand and a value\nOpen Gift card withdrawal, choose a brand, then a fixed value or a custom amount within that brand range. A review step shows what will be deducted from your wallet.\n\n## Delivery\nThe code is shown only to you after delivery is verified. It is stored encrypted and is never printed in logs or messages.\n\n## Good to know\n- Gift card values and brands can change over time.\n- Keep your code private; anyone with the code can use it.\n- If a brand fails, the amount returns to your wallet.'],
  ['zovo-seller-features', 'ZOVO Seller features at a glance', 'product', 'A plain list of what is available on the website, the Telegram bots and the dashboard.',
    '## For sellers\n- Step-by-step listing form with an instant price.\n- Wallet with bank, UPI and gift card withdrawals.\n- Live chat, support tickets and a help center.\n- Goals, notes, favourites and a calculator in the tools hub.\n\n## On Telegram\n- A mini app and two bots for the main flows and for support.\n\n## For the team\n- Admin review queue, payout confirmation and audit logs.\n\nFeatures are added over time. The What is new page lists what is live today.'],
  ['how-zovo-seller-keeps-accounts-secure', 'How ZOVO Seller keeps accounts and payouts secure', 'security', 'The protections that are built in, and the habits that keep you safe.',
    '## Built in\n- Passwords are stored with Argon2id.\n- Gift codes and payout details are encrypted at rest and masked on screen.\n- Requests are protected against cross-site request forgery and rate limited.\n\n## Your part\n- Use a strong, unique password or sign in with a provider you trust.\n- Never share a code, OTP or password with anyone, including people who claim to be support.\n- Check the website address before signing in.\n\n## If something looks wrong\nContact support from the Contact page or live chat. No security system is perfect, so tell us early.']
];
/** Starter posts (idempotent by slug, runs once). They are plain how-to content, written by the site team. */
async function seedPosts() {
  if (await db.getSetting('blog_seeded_22', false)) return 0; let n = 0;
  for (const [slug, title, cat, ex, body] of POSTS) {
    const c = (await db.query('SELECT id FROM blog_categories WHERE slug=$1', [cat])).rows[0];
    const r = await db.query(`INSERT INTO cms_pages(kind,slug,title,excerpt,body,status,category_id,tags,published_at,meta_description) VALUES ('blog',$1,$2,$3,$4,'published',$5,$6,now() - ($7 || ' days')::interval,$3) ON CONFLICT (kind,slug) DO NOTHING`,
      [slug, title, ex, body, c ? c.id : null, [cat], String(n * 3 + 1)]);
    n += r.rowCount;
  }
  await db.setSetting('blog_seeded_22', true); return n;
}
module.exports = { listPublic, getPublic, getAny, related, categories, category, adminList, save, remove, saveCategory, removeCategory, seedPosts, readMin, slugify, parseTags };
