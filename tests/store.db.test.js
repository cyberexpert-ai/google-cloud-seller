'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/store.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const run = process.env.STORE_DB_TEST === '1';
const d = run ? test : test.skip;

d('gift store: brands x denominations become withdrawable cards', async () => {
  const db = require('../backend/db'); const s = require('../backend/services/giftStore');
  await db.query("DELETE FROM system_settings WHERE key='giftcard_denominations'"); await db.query('DELETE FROM gift_cards WHERE managed');
  await s.bootSync();
  const n = (await db.query('SELECT count(*) n FROM gift_cards WHERE managed AND active')).rows[0].n;
  assert.strictEqual(Number(n), 8 * 14);
  const a = (await db.query(`SELECT name,price,image_url,for_withdrawal FROM gift_cards WHERE managed AND brand='AJIO' AND price=500`)).rows[0];
  assert.strictEqual(a.image_url, '/gift-card-images/ajio/AJIO-500.png'); assert.strictEqual(a.for_withdrawal, true); assert.match(a.name, /AJIO/);
  await s.setDenoms('500, 1,000, 5000'); await s.syncProducts();
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE managed AND active AND brand='AJIO'`)).rows[0].n), 3);
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE managed AND brand='AJIO' AND price=50000 AND active`)).rows[0].n), 0); // deactivated, not deleted
  const b = await s.saveBrand({ name: 'Test Brand', slug: 'Test Brand', active: true, denominations: '100, 200', image_ext: 'jpg' });
  assert.strictEqual(b.slug, 'test-brand');
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE managed AND active AND brand='Test Brand'`)).rows[0].n), 2);
  await assert.rejects(() => s.saveBrand({ name: 'Dup', slug: 'test-brand' }), /already exists/);
  await s.deleteBrand(b.id);
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM gift_cards WHERE brand='Test Brand' AND active`)).rows[0].n), 0);
  await s.setDenoms(s.DEFAULT_DENOMS); await s.syncProducts();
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
