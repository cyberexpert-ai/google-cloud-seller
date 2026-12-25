'use strict';
// Gift card store: admin-managed brands x fixed denominations. Every active brand/denomination pair becomes one
// withdrawable product (gift_cards row, managed=true) so the existing, tested withdrawal flow is reused unchanged.
// Card pictures are static files in the repository: frontend/public/gift-card-images/<slug>/<SLUG>-<amount>.<ext>
const db = require('../db');
const wallet = require('./wallet');
const { AppError } = wallet;

const DEFAULT_DENOMS = [500, 1000, 1500, 2000, 2500, 5000, 10000, 20000, 25000, 30000, 35000, 40000, 45000, 50000];
const SLUG = /^[a-z0-9-]{2,40}$/;

function cleanDenoms(list) {
  // "1,000" is one thousand; values are separated by a comma and a space, a semicolon or a new line.
  const tokens = Array.isArray(list) ? list : String(list || '').replace(/(\d),(\d{3})(?!\d)/g, '$1$2').split(/[\s,;]+/);
  const arr = tokens.map(String).filter((x) => /^[^\d-]*\d[\d.]*$/.test(x)).map((x) => Number(x.replace(/[^\d.]/g, ''))).filter((n) => Number.isFinite(n) && n > 0 && n <= 1000000);
  return [...new Set(arr.map((n) => Math.round(n * 100) / 100))].sort((a, b) => a - b).slice(0, 60);
}
async function getDenoms() { const v = await db.getSetting('giftcard_denominations', null); const c = cleanDenoms(v); return c.length ? c : DEFAULT_DENOMS; }
async function setDenoms(list) { const c = cleanDenoms(list); if (!c.length) throw new AppError('Add at least one denomination'); await db.setSetting('giftcard_denominations', c); return c; }

/** File name rule: ajio -> ajio/AJIO-500.png, google-play -> google-play/GOOGLE-PLAY-500.png */
const imageUrl = (b, amount) => `/gift-card-images/${b.slug}/${b.slug.toUpperCase()}-${amount}.${b.image_ext || 'png'}`;

async function listBrands() { return (await db.query('SELECT * FROM gift_brands ORDER BY sort_order, name')).rows; }

async function saveBrand(b) {
  const slug = String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  const name = String(b.name || '').trim().slice(0, 60);
  if (!SLUG.test(slug)) throw new AppError('Folder name must be 2-40 letters, numbers or hyphens (example: ajio)');
  if (!name) throw new AppError('Brand name is required');
  const ext = ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(b.image_ext) ? b.image_ext : 'png';
  const denoms = b.denominations && String(b.denominations).trim() ? cleanDenoms(b.denominations) : null;
  const pid = b.provider_id && /^[0-9a-f-]{36}$/i.test(b.provider_id) ? b.provider_id : null;
  const active = b.active === true || b.active === 'true';
  const sort = Number.isInteger(Number(b.sort_order)) ? Number(b.sort_order) : 100;
  let row;
  if (b.id) {
    if (!/^[0-9a-f-]{36}$/i.test(b.id)) throw new AppError('Invalid id');
    row = (await db.query('UPDATE gift_brands SET slug=$2,name=$3,active=$4,sort_order=$5,provider_id=$6,denominations=$7,image_ext=$8,updated_at=now() WHERE id=$1 RETURNING *', [b.id, slug, name, active, sort, pid, denoms ? JSON.stringify(denoms) : null, ext])).rows[0];
    if (!row) throw new AppError('Brand not found', 404);
  } else {
    try { row = (await db.query('INSERT INTO gift_brands(slug,name,active,sort_order,provider_id,denominations,image_ext) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [slug, name, active, sort, pid, denoms ? JSON.stringify(denoms) : null, ext])).rows[0]; }
    catch (e) { if (e.code === '23505') throw new AppError('A brand with this folder name already exists'); throw e; }
  }
  await syncProducts();
  return row;
}
async function deleteBrand(id) {
  await db.query('UPDATE gift_cards SET active=false, brand_id=NULL, managed=false WHERE brand_id=$1', [id]); // keeps history of past orders intact
  await db.query('DELETE FROM gift_brands WHERE id=$1', [id]);
}

/** Make gift_cards match brands x denominations. Never deletes rows (orders reference them); removed pairs are only deactivated. */
async function syncProducts() {
  const global = await getDenoms();
  const brands = await listBrands();
  await db.tx(async (c) => {
    const keep = [];
    for (const b of brands) {
      const denoms = cleanDenoms(b.denominations).length ? cleanDenoms(b.denominations) : global;
      for (const amount of denoms) {
        const r = await c.query(
          `INSERT INTO gift_cards(brand,name,price,image_url,managed,brand_id,provider_id,active,sort_order,for_withdrawal,max_per_order)
           VALUES ($1,$2,$3,$4,true,$5,$6,$7,$8,true,10)
           ON CONFLICT (brand_id, price) WHERE managed DO UPDATE SET brand=EXCLUDED.brand,name=EXCLUDED.name,image_url=EXCLUDED.image_url,provider_id=EXCLUDED.provider_id,active=EXCLUDED.active,sort_order=EXCLUDED.sort_order,for_withdrawal=true,updated_at=now()
           RETURNING id`,
          [b.name, `${b.name} ₹${amount.toLocaleString('en-IN')}`, amount, imageUrl(b, amount), b.id, b.provider_id, b.active, b.sort_order]);
        keep.push(r.rows[0].id);
      }
    }
    await c.query('UPDATE gift_cards SET active=false, updated_at=now() WHERE managed AND active AND NOT (id = ANY($1::uuid[]))', [keep]);
  });
}
/** At boot only seed the products once; later changes come from the admin panel so manual tweaks are never overwritten by a restart. */
async function bootSync() { const n = Number((await db.query('SELECT count(*) n FROM gift_cards WHERE managed')).rows[0].n); if (n === 0) await syncProducts(); }
module.exports = { bootSync, DEFAULT_DENOMS, cleanDenoms, getDenoms, setDenoms, listBrands, saveBrand, deleteBrand, syncProducts, imageUrl };
