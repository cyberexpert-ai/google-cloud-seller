'use strict';
// Gift card store: admin-managed brands x fixed denominations. Every active brand/denomination pair becomes one
// withdrawable product (gift_cards row, managed=true) so the existing, tested withdrawal flow is reused unchanged.
// ONE picture per brand (1200x400), shared by every variant: repository file gift-card-images/<slug>.png, or an admin upload.
// Each brand also has an optional Custom variant with an admin-set minimum and maximum.
const db = require('../db');
const wallet = require('./wallet');
const { AppError } = wallet;

const DEFAULT_DENOMS = [500, 1000, 2000, 5000, 10000, 20000, 25000, 50000];
const SLUG = /^[a-z0-9-]{2,40}$/;
const fs = require('fs');
const path = require('path');
const media = require('./media');

function cleanDenoms(list) {
  // "1,000" is one thousand; values are separated by a comma and a space, a semicolon or a new line.
  const tokens = Array.isArray(list) ? list : String(list || '').replace(/(\d),(\d{3})(?!\d)/g, '$1$2').split(/[\s,;]+/);
  const arr = tokens.map(String).filter((x) => /^[^\d-]*\d[\d.]*$/.test(x)).map((x) => Number(x.replace(/[^\d.]/g, ''))).filter((n) => Number.isFinite(n) && n > 0 && n <= 1000000);
  return [...new Set(arr.map((n) => Math.round(n * 100) / 100))].sort((a, b) => a - b).slice(0, 60);
}
async function getDenoms() { const v = await db.getSetting('giftcard_denominations', null); const c = cleanDenoms(v); return c.length ? c : DEFAULT_DENOMS; }
async function setDenoms(list) { const c = cleanDenoms(list); if (!c.length) throw new AppError('Add at least one denomination'); await db.setSetting('giftcard_denominations', c); return c; }

/** One picture per brand. Admin upload wins; otherwise the repository file gift-card-images/<slug>.<ext>. */
const imageUrl = (b) => (b.image_path ? media.urlFor(b.image_path) : `/gift-card-images/${b.slug}.${b.image_ext || 'png'}`);

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
async function listBrands() { return (await db.query('SELECT b.*, (SELECT count(*) FROM gift_cards g WHERE g.brand_id=b.id AND g.managed AND g.active) AS variants FROM gift_brands b ORDER BY b.sort_order, b.name')).rows.map((b) => ({ ...b, image_url: imageUrl(b) })); }

async function saveBrand(b) {
  const name = String(b.name || '').trim().slice(0, 60);
  const slug = String(b.slug || name).trim().toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
  if (!SLUG.test(slug)) throw new AppError('Brand id must be 2-40 letters, numbers or hyphens (example: amazon-pay)');
  if (!name) throw new AppError('Brand name is required');
  const ext = ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(b.image_ext) ? b.image_ext : 'png';
  const denoms = b.denominations && String(b.denominations).trim() ? cleanDenoms(b.denominations) : null;
  const pid = b.provider_id && /^[0-9a-f-]{36}$/i.test(b.provider_id) ? b.provider_id : null;
  const active = b.active === true || b.active === 'true';
  const customOn = b.custom_enabled === true || b.custom_enabled === 'true';
  const cmin = num(b.custom_min, 500); const cmax = num(b.custom_max, 50000);
  if (customOn && !(cmin > 0 && cmax >= cmin && cmax <= 1000000)) throw new AppError('Custom amount: the maximum must be at least the minimum, and both must be above 0');
  const sort = Number.isInteger(Number(b.sort_order)) ? Number(b.sort_order) : 100;
  const desc = b.description ? String(b.description).slice(0, 500) : null;
  const cat = b.category ? String(b.category).slice(0, 40) : null;
  let row;
  const args = [slug, name, active, sort, pid, denoms ? JSON.stringify(denoms) : null, ext, desc, cat, customOn, cmin, cmax];
  if (b.id) {
    if (!/^[0-9a-f-]{36}$/i.test(b.id)) throw new AppError('Invalid id');
    try { row = (await db.query('UPDATE gift_brands SET slug=$2,name=$3,active=$4,sort_order=$5,provider_id=$6,denominations=$7,image_ext=$8,description=$9,category=$10,custom_enabled=$11,custom_min=$12,custom_max=$13,updated_at=now() WHERE id=$1 RETURNING *', [b.id, ...args])).rows[0]; }
    catch (e) { if (e.code === '23505') throw new AppError('Another brand already uses this id'); throw e; }
    if (!row) throw new AppError('Brand not found', 404);
  } else {
    try { row = (await db.query('INSERT INTO gift_brands(slug,name,active,sort_order,provider_id,denominations,image_ext,description,category,custom_enabled,custom_min,custom_max) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *', args)).rows[0]; }
    catch (e) { if (e.code === '23505') throw new AppError('A brand with this id already exists'); throw e; }
  }
  await syncProducts(row.id);
  return { ...row, image_url: imageUrl(row) };
}

/** Image must be PNG or JPEG and exactly 1200 x 400 pixels. Reads the size from the file header, no image library needed. */
function imageSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const st = fs.fstatSync(fd); const buf = Buffer.alloc(Math.min(st.size, 262144)); fs.readSync(fd, buf, 0, buf.length, 0);
    if (buf.subarray(0, 4).toString('hex') === '89504e47') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i += 1; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
    return null;
  } finally { fs.closeSync(fd); }
}
async function setBrandImage(id, file) {
  const row = (await db.query('SELECT * FROM gift_brands WHERE id=$1', [id])).rows[0];
  if (!row) { media.discard(file); throw new AppError('Brand not found', 404); }
  const size = file && file.path ? imageSize(file.path) : null;
  if (!size || size.w !== 1200 || size.h !== 400) { media.discard(file); throw new AppError(`Brand photo must be a PNG or JPEG of exactly 1200 x 400 pixels${size ? ` (this one is ${size.w} x ${size.h})` : ''}`); }
  const f = media.acceptUpload(file, ['image/png', 'image/jpeg'], 2 * 1024 * 1024);
  await db.query('UPDATE gift_brands SET image_path=$2, updated_at=now() WHERE id=$1', [id, f.name]);
  if (row.image_path) media.removeMedia(row.image_path);
  await syncProducts(id);
  return imageUrl({ ...row, image_path: f.name });
}
async function clearBrandImage(id) {
  const old = (await db.query('SELECT image_path FROM gift_brands WHERE id=$1', [id])).rows[0];
  if (!old) throw new AppError('Brand not found', 404);
  await db.query('UPDATE gift_brands SET image_path=NULL, updated_at=now() WHERE id=$1', [id]);
  if (old.image_path) media.removeMedia(old.image_path);
  await syncProducts(id);
}
async function deleteBrand(id) {
  const b = (await db.query('SELECT image_path FROM gift_brands WHERE id=$1', [id])).rows[0];
  await db.query('UPDATE gift_cards SET active=false, brand_id=NULL, managed=false WHERE brand_id=$1', [id]); // keeps history of past orders intact
  await db.query('DELETE FROM gift_brands WHERE id=$1', [id]);
  if (b && b.image_path) media.removeMedia(b.image_path);
}

/** Make gift_cards match brands x (fixed variants + one Custom variant). One batched statement; never deletes rows (orders reference them). */
async function syncProducts(onlyBrandId = null) {
  const global = await getDenoms();
  const brands = (await listBrands()).filter((b) => !onlyBrandId || b.id === onlyBrandId);
  if (!brands.length) return;
  const cols = { brand: [], name: [], price: [], img: [], bid: [], pid: [], active: [], sort: [], custom: [], cmin: [], cmax: [] };
  for (const b of brands) {
    const denoms = cleanDenoms(b.denominations).length ? cleanDenoms(b.denominations) : global;
    const push = (name, price, custom) => { cols.brand.push(b.name); cols.name.push(name); cols.price.push(price); cols.img.push(b.image_url); cols.bid.push(b.id); cols.pid.push(b.provider_id); cols.active.push(b.active); cols.sort.push(b.sort_order); cols.custom.push(custom); cols.cmin.push(custom ? Number(b.custom_min) : null); cols.cmax.push(custom ? Number(b.custom_max) : null); };
    for (const amount of denoms) push(`${b.name} \u20B9${amount.toLocaleString('en-IN')}`, amount, false);
    if (b.custom_enabled) push(`${b.name} Custom amount`, Number(b.custom_min), true);
  }
  await db.tx(async (c) => {
    // fixed variants
    for (const custom of [false, true]) {
      const idx = cols.custom.map((v, i) => (v === custom ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) continue;
      const pick = (k) => idx.map((i) => cols[k][i]);
      const conflict = custom ? '(brand_id) WHERE managed AND is_custom' : '(brand_id, price) WHERE managed AND NOT is_custom';
      await c.query(
        `INSERT INTO gift_cards(brand,name,price,image_url,managed,brand_id,provider_id,active,sort_order,for_withdrawal,max_per_order,is_custom,custom_min,custom_max)
         SELECT t.brand,t.name,t.price,t.img,true,t.bid,t.pid,t.active,t.sort,true,$11::int,$12::boolean,t.cmin,t.cmax
           FROM unnest($1::text[],$2::text[],$3::numeric[],$4::text[],$5::uuid[],$6::uuid[],$7::boolean[],$8::int[],$9::numeric[],$10::numeric[]) AS t(brand,name,price,img,bid,pid,active,sort,cmin,cmax)
         ON CONFLICT ${conflict} DO UPDATE SET brand=EXCLUDED.brand,name=EXCLUDED.name,price=EXCLUDED.price,image_url=EXCLUDED.image_url,provider_id=EXCLUDED.provider_id,active=EXCLUDED.active,sort_order=EXCLUDED.sort_order,for_withdrawal=true,custom_min=EXCLUDED.custom_min,custom_max=EXCLUDED.custom_max,updated_at=now()`,
        [pick('brand'), pick('name'), pick('price'), pick('img'), pick('bid'), pick('pid'), pick('active'), pick('sort'), pick('cmin'), pick('cmax'), custom ? 1 : 10, custom]);
    }
    // anything of these brands that is no longer wanted is switched off
    for (const b of brands) {
      const denoms = cleanDenoms(b.denominations).length ? cleanDenoms(b.denominations) : global;
      await c.query('UPDATE gift_cards SET active=false, updated_at=now() WHERE managed AND active AND brand_id=$1 AND NOT is_custom AND NOT (price = ANY($2::numeric[]))', [b.id, denoms]);
      if (!b.custom_enabled) await c.query('UPDATE gift_cards SET active=false, updated_at=now() WHERE managed AND active AND brand_id=$1 AND is_custom', [b.id]);
    }
  });
}
/** Load the catalogue (database/seed/gift_brands.json) once. Later admin deletions are never undone by a restart. */
async function seedCatalog() {
  if (await db.getSetting('giftcard_catalog_seeded', false)) return 0;
  let list = [];
  try { list = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'seed', 'gift_brands.json'), 'utf8')); } catch { return 0; }
  const rows = list.filter((x) => SLUG.test(x.slug));
  await db.query(
    `INSERT INTO gift_brands(slug,name,category,sort_order)
     SELECT t.slug,t.name,t.category,100+t.ord FROM unnest($1::text[],$2::text[],$3::text[],$4::int[]) AS t(slug,name,category,ord)
     ON CONFLICT (slug) DO UPDATE SET category=COALESCE(gift_brands.category, EXCLUDED.category)`,
    [rows.map((x) => x.slug), rows.map((x) => x.name), rows.map((x) => x.category || null), rows.map((_x, i) => i)]);
  await db.setSetting('giftcard_catalog_seeded', true);
  return rows.length;
}
/** At boot: load the catalogue once, then make the products once. Later changes come from the admin panel. */
async function bootSync() {
  const added = await seedCatalog();
  const n = Number((await db.query('SELECT count(*) n FROM gift_cards WHERE managed')).rows[0].n);
  const missing = Number((await db.query(`SELECT count(*) n FROM gift_brands b WHERE b.active AND NOT EXISTS (SELECT 1 FROM gift_cards g WHERE g.brand_id=b.id AND g.managed)`)).rows[0].n);
  if (n === 0 || added || missing) await syncProducts();
}
module.exports = { bootSync, seedCatalog, DEFAULT_DENOMS, cleanDenoms, getDenoms, setDenoms, listBrands, saveBrand, deleteBrand, setBrandImage, clearBrandImage, syncProducts, imageUrl, imageSize };
