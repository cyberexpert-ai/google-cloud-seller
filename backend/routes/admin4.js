'use strict';
// Admin API, release 1.4: gift card withdrawals, gift card providers (many), provider connection tests, provider call log. Mounted before admin3.
const router = require('express').Router();
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const gw = require('../services/giftWithdrawals');
const providers = require('../services/providers');
const wallet = require('../services/wallet');
const { AppError } = wallet;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bool = (v) => v === true || v === 'true' || v === '1' || v === 1 || v === 'on';
const UUID = /^[0-9a-f-]{36}$/i;
const checkId = (id) => { if (!UUID.test(String(id))) throw new AppError('Invalid id', 400); return id; };

router.get('/dashboard2', requireAdmin('read'), wrap(async (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(await require('../services/dashboards').forAdmin()); }));

router.get('/search', requireAdmin('read'), wrap(async (req, res) => {
  const term = String(req.query.q || '').trim().slice(0, 60); if (term.length < 3) return res.json([]);
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`; const out = [];
  const add = (rows, type, link, label) => rows.forEach((r) => out.push({ type, label: label(r), link: link(r) }));
  add((await db.query(`SELECT id, full_name, email FROM users WHERE email ILIKE $1 OR full_name ILIKE $1 LIMIT 5`, [like])).rows, 'User', () => 'users', (r) => `${r.full_name} - ${r.email}`);
  add((await db.query(`SELECT listing_code, service_name, status FROM listings WHERE listing_code ILIKE $1 OR service_name ILIKE $1 LIMIT 5`, [like])).rows, 'Listing', () => 'listings', (r) => `${r.listing_code} - ${r.service_name} (${r.status})`);
  add((await db.query(`SELECT withdrawal_code, amount, status FROM withdrawals WHERE withdrawal_code ILIKE $1 LIMIT 5`, [like])).rows, 'Withdrawal', () => 'withdrawals', (r) => `${r.withdrawal_code} - ${r.amount} (${r.status})`);
  add((await db.query(`SELECT withdrawal_code, total, status FROM gift_withdrawals WHERE withdrawal_code ILIKE $1 LIMIT 5`, [like])).rows, 'Gift card withdrawal', () => 'giftwd', (r) => `${r.withdrawal_code} - ${r.total} (${r.status})`);
  res.json(out);
}));

// ---- settings ----
router.get('/giftwd/settings', requireAdmin('*'), wrap(async (_req, res) => res.json(await gw.getSettings())));
router.put('/giftwd/settings', requireAdmin('*'), wrap(async (req, res) => {
  const out = await gw.saveSettings(req.body || {});
  await audit(req, 'giftwd_settings', 'settings', null, out);
  res.json(out);
}));

// ---- products (reuse gift_cards): availability for withdrawal + provider ----
router.get('/giftwd/products', requireAdmin('*'), wrap(async (_req, res) => res.json((await db.query(
  `SELECT g.id,g.brand,g.name,g.price,g.active,g.for_withdrawal,g.provider_id,g.provider_sku,g.stock,p.name AS provider_name FROM gift_cards g LEFT JOIN gift_card_providers p ON p.id=g.provider_id ORDER BY g.brand,g.price`)).rows)));
router.put('/giftwd/products/:id', requireAdmin('*'), wrap(async (req, res) => {
  checkId(req.params.id); const b = req.body || {};
  const pid = b.provider_id ? checkId(b.provider_id) : null;
  if (pid && !(await providers.gcGet(pid))) throw new AppError('Provider not found', 404);
  const r = await db.query('UPDATE gift_cards SET for_withdrawal=$2, provider_id=$3, provider_sku=COALESCE(NULLIF($4,\'\'),provider_sku), updated_at=now() WHERE id=$1 RETURNING id', [req.params.id, bool(b.for_withdrawal), pid, String(b.provider_sku || '').slice(0, 80)]);
  if (!r.rowCount) throw new AppError('Gift card not found', 404);
  await audit(req, 'giftwd_product', 'gift_card', req.params.id, { for_withdrawal: bool(b.for_withdrawal), provider_id: pid });
  res.json({ ok: true });
}));

// ---- requests ----
router.get('/giftwd', requireAdmin('wallet'), wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await gw.listForAdmin(String(req.query.status || ''))); }));
router.post('/giftwd/:id/:action', requireAdmin('wallet'), wrap(async (req, res) => {
  checkId(req.params.id); const b = req.body || {};
  await audit(req, `giftwd_${req.params.action}`, 'gift_withdrawal', req.params.id, { reason: b.reason ? String(b.reason).slice(0, 200) : undefined }); // never logs codes or PINs
  const out = await gw.adminAction(req.params.id, req.params.action, { adminId: req.admin.id, reason: b.reason, codes: b.codes, force: bool(b.force) });
  res.set('Cache-Control', 'no-store'); res.json({ ok: true, status: out.status });
}));

// ---- gift card providers (multiple) ----
router.get('/gc-presets', requireAdmin('*'), (_req, res) => res.json(require('../services/giftProviderPresets').PRESETS));
router.get('/gc-providers', requireAdmin('*'), wrap(async (_req, res) => res.json(await providers.gcList())));
router.post('/gc-providers', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; let out;
  try { out = await providers.gcSave(null, { name: b.name, base_url: b.base_url, api_key: b.api_key, config: b.config, enabled: bool(b.enabled) }); } catch (e) { throw new AppError(e.message); }
  await audit(req, 'gcprovider_create', 'gift_card_provider', out.id, { name: out.name }); res.json(out);
}));
router.put('/gc-providers/:id', requireAdmin('*'), wrap(async (req, res) => {
  checkId(req.params.id); const b = req.body || {}; let out;
  try { out = await providers.gcSave(req.params.id, { name: b.name, base_url: b.base_url, api_key: b.api_key, config: b.config, enabled: bool(b.enabled) }); } catch (e) { throw new AppError(e.message); }
  await audit(req, 'gcprovider_update', 'gift_card_provider', out.id, { name: out.name, enabled: out.enabled }); res.json(out);
}));
router.delete('/gc-providers/:id', requireAdmin('*'), wrap(async (req, res) => { checkId(req.params.id); await providers.gcDelete(req.params.id); await audit(req, 'gcprovider_delete', 'gift_card_provider', req.params.id, {}); res.json({ ok: true }); }));
router.post('/gc-providers/:id/test', requireAdmin('*'), wrap(async (req, res) => {
  checkId(req.params.id); const r = await providers.gcGet(req.params.id); if (!r) throw new AppError('Provider not found', 404);
  res.json(await providers.testConnection(r, { kind: 'giftcard', providerId: r.id }));
}));
// connection test for the single-provider kinds (payout, upi_verify, legacy giftcard)
router.post('/provider-test/:kind', requireAdmin('*'), wrap(async (req, res) => {
  if (!providers.KINDS.includes(req.params.kind)) throw new AppError('Unknown provider', 404);
  res.json(await providers.testConnection(await providers.getConfig(req.params.kind), { kind: req.params.kind }));
}));
router.get('/provider-log', requireAdmin('*'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM provider_transactions ORDER BY created_at DESC LIMIT 200')).rows)));


// ---- gift card store: brands x denominations (release 1.6) ----
const store = require('../services/giftStore');
router.get('/gift-store', requireAdmin('read'), wrap(async (_req, res) => res.json({ denominations: await store.getDenoms(), defaults: store.DEFAULT_DENOMS, brands: await store.listBrands(), providers: (await db.query('SELECT id,name FROM gift_card_providers ORDER BY name')).rows })));
router.put('/gift-store/denominations', requireAdmin('*'), wrap(async (req, res) => { const d = await store.setDenoms(req.body?.denominations); await store.syncProducts(); await audit(req, 'gift_denoms', 'setting', 'giftcard_denominations', { count: d.length }); res.json({ ok: true, denominations: d }); }));
router.post('/gift-store/brands', requireAdmin('*'), wrap(async (req, res) => { const r = await store.saveBrand(req.body || {}); await audit(req, 'gift_brand_save', 'gift_brand', r.id, { slug: r.slug }); res.json(r); }));
router.delete('/gift-store/brands/:id', requireAdmin('*'), wrap(async (req, res) => { checkId(req.params.id); await store.deleteBrand(req.params.id); await audit(req, 'gift_brand_delete', 'gift_brand', req.params.id, {}); res.json({ ok: true }); }));
router.post('/gift-store/sync', requireAdmin('*'), wrap(async (_req, res) => { await store.syncProducts(); res.json({ ok: true }); }));

module.exports = router;
