'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/store.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const run = process.env.STORE_DB_TEST === '1';
const d = run ? test : test.skip;

d('gift store: one photo per brand, fixed variants + custom range, admin edit/delete', async () => {
  const db = require('../backend/db'); const s = require('../backend/services/giftStore'); const gw = require('../backend/services/giftWithdrawals');
  await db.query("DELETE FROM system_settings WHERE key IN ('giftcard_denominations','giftcard_catalog_seeded')"); await db.query('DELETE FROM gift_cards WHERE managed');
  await s.bootSync();
  const brands = Number((await db.query('SELECT count(*) n FROM gift_brands')).rows[0].n);
  assert.ok(brands >= 300, `brands ${brands}`);
  const n = Number((await db.query('SELECT count(*) n FROM gift_cards WHERE managed AND active')).rows[0].n);
  assert.strictEqual(n, brands * 9); // 8 fixed variants + 1 custom per brand
  const a = (await db.query(`SELECT image_url, is_custom, price FROM gift_cards WHERE managed AND brand='Myntra' ORDER BY is_custom, price`)).rows;
  assert.strictEqual(a.length, 9); assert.ok(a.every((r) => r.image_url === '/gift-card-images/myntra.png'), 'same picture for every variant');
  assert.deepStrictEqual(a.filter((r) => !r.is_custom).map((r) => Number(r.price)), [500, 1000, 2000, 5000, 10000, 20000, 25000, 50000]);
  // edit a brand: own variants + custom range
  const my = (await s.listBrands()).find((x) => x.slug === 'myntra');
  await s.saveBrand({ ...my, denominations: '1000, 3000', custom_enabled: true, custom_min: 700, custom_max: 9000 });
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE managed AND active AND brand='Myntra' AND NOT is_custom`)).rows[0].n), 2);
  const c = (await db.query(`SELECT id,custom_min,custom_max FROM gift_cards WHERE managed AND active AND brand='Myntra' AND is_custom`)).rows[0];
  assert.deepStrictEqual([Number(c.custom_min), Number(c.custom_max)], [700, 9000]);
  await assert.rejects(() => s.saveBrand({ ...my, custom_enabled: true, custom_min: 900, custom_max: 100 }), /maximum/);
  // custom amount rules
  const q = await gw.quote(c.id, 1, 1234); assert.strictEqual(q.value, 1234);
  await assert.rejects(() => gw.quote(c.id, 1, 600), /between 700 and 9000/);
  await assert.rejects(() => gw.quote(c.id, 1, 9001), /between/);
  await assert.rejects(() => gw.quote(c.id, 1, 1000.5), /whole rupee/);
  // add, duplicate, delete
  const b = await s.saveBrand({ name: 'Test Brand', slug: 'Test Brand', active: true, denominations: '100, 200', custom_enabled: false });
  assert.strictEqual(b.slug, 'test-brand');
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE managed AND active AND brand='Test Brand'`)).rows[0].n), 2);
  await assert.rejects(() => s.saveBrand({ name: 'Dup', slug: 'test-brand' }), /already exists/);
  await s.deleteBrand(b.id);
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE brand='Test Brand' AND active`)).rows[0].n), 0);
  // restart does not bring deleted brands back and does not duplicate anything
  await s.bootSync(); assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_brands WHERE slug='test-brand'`)).rows[0].n), 0);
  await s.saveBrand({ ...(await s.listBrands()).find((x) => x.slug === 'myntra'), denominations: '', custom_min: 500, custom_max: 50000 });
});

d('SEO templates: built-ins seeded once, custom saved, built-in protected', async () => {
  const db = require('../backend/db'); const t = require('../backend/services/seoTemplates');
  await t.ensureBuiltins(); await t.ensureBuiltins();
  assert.strictEqual(Number((await db.query('SELECT count(*) n FROM seo_templates WHERE builtin')).rows[0].n), 10);
  const id = await t.save({ name: 'My layout', description: 'x', html: '<h1>{{title}}</h1><script>alert(1)</script>{{body}}' });
  assert.strictEqual(id, 'my-layout'); assert.ok(!/script/i.test((await t.get(id)).html));
  await assert.rejects(() => t.save({ id: 'landing', name: 'Landing', html: '<p>x</p>' }), /Built-in/);
  await t.remove('landing'); assert.ok(await t.get('landing'));
  await t.remove(id); assert.strictEqual(await t.get(id), undefined);
});
