'use strict';
// Admin API, release 1.8 (mounted before admin4): brand photos, optional rejection screenshots, WhatsApp and AI assistant settings.
const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const wallet = require('../services/wallet');
const { AppError } = wallet;
const media = require('../services/media');
const store = require('../services/giftStore');
const brand = require('../services/brand');
const wa = require('../services/whatsapp');
const ai = require('../services/aiAssistant');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const UUID = /^[0-9a-f-]{36}$/i;
const checkId = (id) => { if (!UUID.test(String(id))) throw new AppError('Invalid id', 400); return id; };
const bool = (v) => v === true || v === 'true' || v === '1' || v === 1 || v === 'on';
const disk = multer({ storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, media.tmpDir()), filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`) }), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });

// ---------------- optional screenshot when rejecting ----------------
// Works on the existing reject endpoints: the admin form may send multipart with a "proof" image. No image = nothing changes.
const REJECT_ROUTES = [ // [route, kind, applies-before-parsing, is-a-rejection-after-parsing]
  ['/listings/:id/status', 'listing', () => true, (req) => req.body && req.body.status === 'rejected'],
  ['/withdrawals/:id/:action', 'withdrawal', (req) => req.params.action === 'reject', () => true],
  ['/giftwd/:id/:action', 'gift_withdrawal', (req) => ['reject', 'refund'].includes(req.params.action), () => true],
];
for (const [route, kind, applies, isReject] of REJECT_ROUTES) {
  const afterParse = (req, res, next) => (err) => {
    if (err) return next(new AppError(err.code === 'LIMIT_FILE_SIZE' ? 'Screenshot is too large (max 6 MB)' : 'Could not read the screenshot'));
    if (!req.file) return next();
    if (!isReject(req) || !UUID.test(String(req.params.id))) { media.discard(req.file); return next(); }
    let saved;
    try { saved = media.acceptUpload(req.file, media.IMAGES, 5 * 1024 * 1024); } catch (e) { return next(new AppError(e.message)); }
    res.on('finish', () => {
      if (res.statusCode >= 300) { media.removeMedia(saved.name); return; }
      db.query(`INSERT INTO rejection_proofs(kind,ref_id,file_path,admin_id) VALUES ($1,$2,$3,$4)
                ON CONFLICT (kind,ref_id) DO UPDATE SET file_path=EXCLUDED.file_path, admin_id=EXCLUDED.admin_id, created_at=now()`, [kind, req.params.id, saved.name, req.admin && req.admin.id])
        .catch((e) => { console.error('rejection proof not saved:', e.message); media.removeMedia(saved.name); });
    });
    return next();
  };
  router.post(route, (req, res, next) => {
    // JSON requests and other actions (for example "paid", which has its own upload) are left untouched.
    if (!applies(req) || !/^multipart\/form-data/i.test(req.get('content-type') || '')) return next();
    return requireAdmin('read')(req, res, (e) => (e ? next(e) : disk.single('proof')(req, res, afterParse(req, res, next))));
  });
}
router.get('/rejection-proof/:kind/:id', requireAdmin('read'), wrap(async (req, res) => {
  const r = (await db.query('SELECT file_path FROM rejection_proofs WHERE kind=$1 AND ref_id=$2', [req.params.kind, checkId(req.params.id)])).rows[0];
  if (!r) throw new AppError('Not found', 404);
  res.set('Cache-Control', 'private, no-store'); res.sendFile(media.fileFor(r.file_path));
}));
router.get('/rejection-proofs', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT kind, ref_id FROM rejection_proofs')).rows)));

// ---------------- gift store: brands with ONE photo each ----------------
router.get('/gift-store', requireAdmin('read'), wrap(async (_req, res) => {
  const brands = await store.listBrands();
  res.json({ denominations: await store.getDenoms(), defaults: store.DEFAULT_DENOMS, brands, categories: [...new Set(brands.map((b) => b.category).filter(Boolean))].sort(), providers: (await db.query('SELECT id,name FROM gift_card_providers ORDER BY name')).rows });
}));
router.post('/gift-store/brands/:id/image', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => {
  checkId(req.params.id); if (!req.file) throw new AppError('Choose a picture');
  const url = await store.setBrandImage(req.params.id, req.file);
  await audit(req, 'gift_brand_image', 'gift_brand', req.params.id); res.json({ ok: true, image_url: url });
}));
router.delete('/gift-store/brands/:id/image', requireAdmin('*'), wrap(async (req, res) => { await store.clearBrandImage(checkId(req.params.id)); res.json({ ok: true }); }));

// ---------------- assistant icon (admin uploads the robot icon) ----------------
router.post('/branding/bot_icon', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => {
  if (!req.file) throw new AppError('Choose a file');
  const f = media.acceptUpload(req.file, media.IMAGES, 2 * 1024 * 1024);
  const old = (await db.query('SELECT file_path FROM site_assets WHERE key=$1', ['bot_icon'])).rows[0];
  await db.query(`INSERT INTO site_assets(key,file_path) VALUES ('bot_icon',$1) ON CONFLICT (key) DO UPDATE SET file_path=EXCLUDED.file_path, updated_at=now()`, [f.name]);
  if (old) media.removeMedia(old.file_path);
  brand.invalidate(); await audit(req, 'branding_upload', 'asset', 'bot_icon'); res.json({ url: media.urlFor(f.name) });
}));
router.delete('/branding/bot_icon', requireAdmin('*'), wrap(async (_req, res) => {
  const old = (await db.query(`DELETE FROM site_assets WHERE key='bot_icon' RETURNING file_path`)).rows[0];
  if (old) media.removeMedia(old.file_path); brand.invalidate(); res.json({ ok: true });
}));

// ---------------- AI assistant settings ----------------
router.get('/ai', requireAdmin('*'), wrap(async (_req, res) => res.json(await ai.adminState())));
router.put('/ai', requireAdmin('*'), wrap(async (req, res) => { await ai.saveSettings(req.body || {}); await audit(req, 'ai_settings', 'settings', null, {}); res.json(await ai.adminState()); }));

// ---------------- WhatsApp settings ----------------
router.get('/whatsapp', requireAdmin('*'), wrap(async (_req, res) => res.json(await wa.adminState())));
router.put('/whatsapp', requireAdmin('*'), wrap(async (req, res) => { await wa.saveSettings(req.body || {}); await audit(req, 'whatsapp_settings', 'settings', null, {}); res.json(await wa.adminState()); }));
router.post('/whatsapp/test', requireAdmin('*'), wrap(async (req, res) => {
  const to = String(req.body?.to || '').replace(/\D/g, ''); if (to.length < 8) throw new AppError('Enter the phone number with country code, digits only');
  res.json(await wa.sendText(to, 'Test message from your admin panel. WhatsApp is connected.'));
}));

module.exports = router;
void bool; void path;
