'use strict';
// Admin API added in this release. Mounted BEFORE routes/admin.js so that the routes defined here (banners, paid-with-proof, exports) win.
const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const config = require('../../config');
const { requireAdmin, audit } = require('../middleware/auth');
const media = require('../services/media');
const brand = require('../services/brand');
const features = require('../services/features');
const giftcards = require('../services/giftcards');
const proofs = require('../services/proofs');
const wallet = require('../services/wallet');
const tg = require('../services/telegram');
const { toCsv } = require('../services/csv');
const { publicConfig, credentials } = require('../services/firebase');
const { AppError } = wallet;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const disk = multer({ storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, media.tmpDir()), filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`) }), limits: { fileSize: 10 * 1024 * 1024, files: 3 } });
const mem = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const bool = (v, d = false) => (v === undefined || v === null || v === '' ? d : ['true', '1', 'on', true, 1].includes(v));
const SOUND_EVENTS = { success: 'Any success', error: 'Any error', login: 'Login', notification: 'New notification', listing_submitted: 'Listing submitted', listing_approved: 'Listing approved',
  listing_rejected: 'Listing rejected', withdrawal_requested: 'Withdrawal requested', withdrawal_paid: 'Withdrawal paid', giftcard: 'Gift card purchased', ticket: 'Ticket / chat sent', chat_reply: 'Support reply', banner: 'Announcement popup', referral: 'Referral reward' };

// ================= branding, general settings, sounds =================
router.get('/app-settings', requireAdmin('read'), wrap(async (_req, res) => {
  const assets = Object.fromEntries((await db.query('SELECT key,file_path FROM site_assets')).rows.map((r) => [r.key, `/media/${r.file_path}`]));
  const sounds = Object.fromEntries((await db.query('SELECT event_key,file_path FROM sound_assets')).rows.map((r) => [r.event_key, `/media/${r.file_path}`]));
  const gst = await features.gstSettings();
  res.json({
    site_name: await db.getSetting('site_name', 'FINZO CLOUD'), company_name: await db.getSetting('company_name', ''),
    gst_percent: gst.percent, gst_on_withdrawal: gst.onWithdrawal, gst_on_giftcard: gst.onGiftCard, fees: await features.feeConfig(),
    features: await features.getFeatures(), feature_labels: features.FEATURE_LABELS,
    supported_payment_methods: await db.getSetting('supported_payment_methods', ['bank', 'upi']),
    withdrawal_channel_id: await db.getSetting('withdrawal_channel_id', ''), signup_channel_id: await db.getSetting('signup_channel_id', ''),
    channel_attach_proof: (await db.getSetting('channel_attach_proof', true)) !== false,
    assets, sounds, sound_events: SOUND_EVENTS,
    status: { notifier_bot: Boolean(config.notifier.token), firebase_web: publicConfig().enabled, firebase_admin: Boolean((() => { try { return credentials(); } catch { return null; } })()), giftcard_provider: giftcards.providerName(), storage_dir: config.storageDir },
  });
}));
router.put('/app-settings', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const set = {};
  if (b.site_name !== undefined) { const v = String(b.site_name).trim(); if (v.length < 2 || v.length > 40) throw new AppError('Site name must be 2-40 characters'); set.site_name = v; }
  if (b.company_name !== undefined) set.company_name = String(b.company_name).trim().slice(0, 40);
  if (b.gst_percent !== undefined) { const v = Number(b.gst_percent); if (!(v >= 0 && v <= 100)) throw new AppError('GST must be between 0 and 100'); set.gst_percent = v; }
  for (const [k, key] of [['platform_fee_flat', 'withdrawal_fee'], ['platform_fee_percent', 'platform_fee_percent'], ['rbi_fee_flat', 'rbi_fee_flat'], ['rbi_fee_percent', 'rbi_fee_percent'], ['giftcard_provider_fee_percent', 'giftcard_provider_fee_percent']]) {
    if (b[k] === undefined) continue; const v = Number(b[k]);
    if (!(v >= 0 && v <= (k.endsWith('percent') ? 100 : 100000))) throw new AppError(`${k} is out of range`); set[key] = v;
  }
  for (const k of ['gst_on_withdrawal', 'gst_on_giftcard', 'channel_attach_proof']) if (b[k] !== undefined) set[k] = bool(b[k]);
  if (b.features) { const f = {}; for (const k of Object.keys(features.FEATURE_DEFAULTS)) if (k in b.features) f[k] = bool(b.features[k]); set.features = { ...(await features.getFeatures()), ...f }; }
  if (b.supported_payment_methods) { const m = b.supported_payment_methods.filter((x) => ['bank', 'upi'].includes(x)); set.supported_payment_methods = m; }
  for (const k of ['withdrawal_channel_id', 'signup_channel_id']) if (b[k] !== undefined) { const v = String(b[k]).trim(); if (v && !/^(-?\d{5,20}|@[A-Za-z0-9_]{4,})$/.test(v)) throw new AppError(`${k}: use a numeric chat id like -1001234567890 or @channelusername`); set[k] = v; }
  for (const [k, v] of Object.entries(set)) await db.setSetting(k, v);
  brand.invalidate();
  await audit(req, 'app_settings', 'settings', null, set);
  res.json({ ok: true });
}));

const BRAND_KEYS = { logo: media.IMAGES, favicon: [...media.IMAGES, ...media.ICONS], og_image: media.IMAGES };
router.post('/branding/:key', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => {
  const allowed = BRAND_KEYS[req.params.key];
  if (!allowed) { media.discard(req.file); throw new AppError('Unknown asset'); }
  if (!req.file) throw new AppError('Choose a file');
  const f = media.acceptUpload(req.file, allowed, 3 * 1024 * 1024);
  const old = (await db.query('SELECT file_path FROM site_assets WHERE key=$1', [req.params.key])).rows[0];
  await db.query(`INSERT INTO site_assets(key,file_path) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET file_path=EXCLUDED.file_path, updated_at=now()`, [req.params.key, f.name]);
  if (old) media.removeMedia(old.file_path);
  brand.invalidate(); await audit(req, 'branding_upload', 'asset', req.params.key);
  res.json({ url: media.urlFor(f.name) });
}));
router.delete('/branding/:key', requireAdmin('*'), wrap(async (req, res) => {
  const old = (await db.query('DELETE FROM site_assets WHERE key=$1 RETURNING file_path', [req.params.key])).rows[0];
  if (old) media.removeMedia(old.file_path);
  brand.invalidate(); res.json({ ok: true });
}));
router.post('/sounds/:event', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => {
  if (!SOUND_EVENTS[req.params.event]) { media.discard(req.file); throw new AppError('Unknown sound event'); }
  if (!req.file) throw new AppError('Choose an audio file (mp3, ogg or wav)');
  const f = media.acceptUpload(req.file, media.AUDIO, 2 * 1024 * 1024);
  const old = (await db.query('SELECT file_path FROM sound_assets WHERE event_key=$1', [req.params.event])).rows[0];
  await db.query(`INSERT INTO sound_assets(event_key,file_path) VALUES ($1,$2) ON CONFLICT (event_key) DO UPDATE SET file_path=EXCLUDED.file_path, updated_at=now()`, [req.params.event, f.name]);
  if (old) media.removeMedia(old.file_path);
  res.json({ url: media.urlFor(f.name) });
}));
router.delete('/sounds/:event', requireAdmin('*'), wrap(async (req, res) => {
  const old = (await db.query('DELETE FROM sound_assets WHERE event_key=$1 RETURNING file_path', [req.params.event])).rows[0];
  if (old) media.removeMedia(old.file_path);
  res.json({ ok: true });
}));

// ================= sell form fields =================
router.get('/listing-fields', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM listing_fields ORDER BY sort_order, created_at')).rows)));
router.post('/listing-fields', requireAdmin('listings'), wrap(async (req, res) => {
  const b = req.body || {};
  const label = String(b.label || '').trim(); if (!label || label.length > 80) throw new AppError('Label is required (max 80 characters)');
  const type = ['text', 'textarea', 'email', 'date', 'number', 'select'].includes(b.field_type) ? b.field_type : 'text';
  const options = type === 'select' ? String(Array.isArray(b.options) ? b.options.join('\n') : (b.options || '')).split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30) : [];
  if (type === 'select' && !options.length) throw new AppError('Add at least one option for a dropdown field');
  const common = [label, bool(b.required, true), bool(b.enabled, true), b.placeholder || null, b.help_text || null, Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 100];
  let row;
  if (b.id) {
    const cur = (await db.query('SELECT * FROM listing_fields WHERE id=$1', [b.id])).rows[0];
    if (!cur) throw new AppError('Field not found', 404);
    if (cur.field_key === 'email' && !bool(b.enabled, true)) throw new AppError('The email field is required for duplicate detection and cannot be disabled');
    row = (await db.query(`UPDATE listing_fields SET label=$2,required=$3,enabled=$4,placeholder=$5,help_text=$6,sort_order=$7,options=$8,field_type=CASE WHEN system THEN field_type ELSE $9 END,updated_at=now() WHERE id=$1 RETURNING *`, [b.id, ...common, JSON.stringify(cur.system ? cur.options : options), type])).rows[0];
  } else {
    const key = String(b.field_key || label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
    if (!/^[a-z][a-z0-9_]{1,29}$/.test(key)) throw new AppError('Field key must start with a letter');
    try { row = (await db.query(`INSERT INTO listing_fields(field_key,label,required,enabled,placeholder,help_text,sort_order,options,field_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [key, ...common, JSON.stringify(options), type])).rows[0]; } catch (e) { if (e.code === '23505') throw new AppError('A field with this key already exists', 409); throw e; }
  }
  await audit(req, 'listing_field_upsert', 'listing_field', row.id, { key: row.field_key });
  res.json(row);
}));
router.delete('/listing-fields/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const r = await db.query('DELETE FROM listing_fields WHERE id=$1 AND NOT system RETURNING field_key', [req.params.id]);
  if (!r.rowCount) throw new AppError('Built-in fields cannot be deleted; disable them instead', 409);
  await audit(req, 'listing_field_delete', 'listing_field', req.params.id); res.json({ ok: true });
}));

// ================= gift cards =================
router.get('/gift-cards', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM gift_cards ORDER BY sort_order, brand, price')).rows)));
router.post('/gift-cards', requireAdmin('listings'), disk.single('image'), wrap(async (req, res) => {
  const b = req.body || {};
  let img = null;
  try {
    const brandName = String(b.brand || '').trim(); const name = String(b.name || '').trim(); const price = Number(b.price);
    if (!brandName || !name) throw new AppError('Brand and name are required');
    if (!(price > 0)) throw new AppError('Price must be greater than 0');
    if (req.file) img = media.acceptUpload(req.file, media.IMAGES, 3 * 1024 * 1024);
    const stock = b.stock === '' || b.stock === undefined || b.stock === null ? null : Math.max(0, parseInt(b.stock, 10));
    const vals = [brandName, name, b.description || null, price, stock, Math.max(1, parseInt(b.max_per_order, 10) || 10), b.provider_sku || null, bool(b.active, true), parseInt(b.sort_order, 10) || 100];
    let row;
    if (b.id) {
      const old = (await db.query('SELECT image_path FROM gift_cards WHERE id=$1', [b.id])).rows[0];
      if (!old) throw new AppError('Gift card not found', 404);
      row = (await db.query(`UPDATE gift_cards SET brand=$2,name=$3,description=$4,price=$5,stock=$6,max_per_order=$7,provider_sku=$8,active=$9,sort_order=$10,image_path=COALESCE($11,image_path),updated_at=now() WHERE id=$1 RETURNING *`, [b.id, ...vals, img && img.name])).rows[0];
      if (img && old.image_path) media.removeMedia(old.image_path);
    } else {
      row = (await db.query(`INSERT INTO gift_cards(brand,name,description,price,stock,max_per_order,provider_sku,active,sort_order,image_path) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [...vals, img && img.name])).rows[0];
    }
    await audit(req, 'giftcard_upsert', 'gift_card', row.id);
    res.json(row);
  } catch (e) { if (img && !res.headersSent) media.removeMedia(img.name); media.discard(req.file); throw e; }
}));
router.delete('/gift-cards/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const used = (await db.query('SELECT 1 FROM gift_card_orders WHERE gift_card_id=$1 LIMIT 1', [req.params.id])).rowCount;
  if (used) { await db.query('UPDATE gift_cards SET active=false WHERE id=$1', [req.params.id]); return res.json({ ok: true, deactivated: true }); }
  const old = (await db.query('DELETE FROM gift_cards WHERE id=$1 RETURNING image_path', [req.params.id])).rows[0];
  if (old) media.removeMedia(old.image_path);
  res.json({ ok: true });
}));
router.get('/gift-card-orders', requireAdmin('read'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE'; if (req.query.status) { p.push(req.query.status); w += ` AND o.status=$1`; }
  res.json((await db.query(`SELECT o.id,o.order_code,o.card_name,o.quantity,o.subtotal,o.gst_amount,o.total,o.status,o.provider,o.error,o.created_at,o.fulfilled_at,u.email FROM gift_card_orders o JOIN users u ON u.id=o.user_id WHERE ${w} ORDER BY o.created_at DESC LIMIT 200`, p)).rows);
}));
router.post('/gift-card-orders/:id/fulfil', requireAdmin('finance'), wrap(async (req, res) => {
  const codes = String(req.body.codes || '').split('\n').map((x) => x.trim()).filter(Boolean);
  await giftcards.markFulfilled(req.params.id, codes);
  await audit(req, 'giftcard_fulfil', 'gift_card_order', req.params.id, { count: codes.length });
  res.json({ ok: true });
}));
router.post('/gift-card-orders/:id/refund', requireAdmin('finance'), wrap(async (req, res) => {
  await giftcards.refund(req.params.id, req.admin.id, req.body.reason || 'refunded by admin');
  await audit(req, 'giftcard_refund', 'gift_card_order', req.params.id); res.json({ ok: true });
}));

// ================= announcement banners (draft -> preview -> publish) =================
const BANNER_SQL = `SELECT *, CASE WHEN image_path IS NULL THEN NULL ELSE '/media/'||image_path END image_url, CASE WHEN audio_path IS NULL THEN NULL ELSE '/media/'||audio_path END audio_url FROM banners`;
router.get('/banners', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query(`${BANNER_SQL} ORDER BY sort_order, created_at DESC`)).rows)));
router.post('/banners', requireAdmin('listings'), disk.fields([{ name: 'image', maxCount: 1 }, { name: 'audio', maxCount: 1 }]), wrap(async (req, res) => {
  const b = req.body || {}; const files = req.files || {}; const saved = [];
  try {
    const title = String(b.title || '').trim(); if (!title) throw new AppError('Title is required');
    let link = String(b.link_url || '').trim(); if (link && !/^https?:\/\//i.test(link) && !link.startsWith('/')) throw new AppError('Link must start with https:// or /');
    const img = files.image && files.image[0] ? media.acceptUpload(files.image[0], media.IMAGES, 5 * 1024 * 1024) : null; if (img) saved.push(img.name);
    const aud = files.audio && files.audio[0] ? media.acceptUpload(files.audio[0], media.AUDIO, 5 * 1024 * 1024) : null; if (aud) saved.push(aud.name);
    const secs = Math.min(600, Math.max(5, parseInt(b.popup_seconds, 10) || 60));
    const vals = [title.slice(0, 120), (b.body || '').slice(0, 1000) || null, link || null, (b.button_text || '').slice(0, 40) || null, secs, bool(b.skippable, true), b.starts_at || null, b.ends_at || null, bool(b.active, true), parseInt(b.sort_order, 10) || 100];
    let row;
    if (b.id) {
      const old = (await db.query('SELECT image_path,audio_path FROM banners WHERE id=$1', [b.id])).rows[0]; if (!old) throw new AppError('Banner not found', 404);
      const rmImg = bool(b.remove_image); const rmAud = bool(b.remove_audio);
      row = (await db.query(`UPDATE banners SET title=$2,body=$3,link_url=$4,button_text=$5,popup_seconds=$6,skippable=$7,starts_at=$8,ends_at=$9,active=$10,sort_order=$11,
        image_path=CASE WHEN $12::text IS NOT NULL THEN $12 WHEN $14 THEN NULL ELSE image_path END, audio_path=CASE WHEN $13::text IS NOT NULL THEN $13 WHEN $15 THEN NULL ELSE audio_path END WHERE id=$1 RETURNING *`,
        [b.id, ...vals, img && img.name, aud && aud.name, rmImg, rmAud])).rows[0];
      if ((img || rmImg) && old.image_path) media.removeMedia(old.image_path);
      if ((aud || rmAud) && old.audio_path) media.removeMedia(old.audio_path);
    } else {
      row = (await db.query(`INSERT INTO banners(title,body,link_url,button_text,popup_seconds,skippable,starts_at,ends_at,active,sort_order,image_path,audio_path,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'draft') RETURNING *`, [...vals, img && img.name, aud && aud.name])).rows[0];
    }
    await audit(req, 'banner_upsert', 'banner', row.id);
    res.json(row);
  } catch (e) { saved.forEach((n) => media.removeMedia(n)); Object.values(files).flat().forEach(media.discard); throw e; }
}));
router.post('/banners/:id/publish', requireAdmin('listings'), wrap(async (req, res) => { await db.query(`UPDATE banners SET status='published' WHERE id=$1`, [req.params.id]); await audit(req, 'banner_publish', 'banner', req.params.id); res.json({ ok: true }); }));
router.post('/banners/:id/unpublish', requireAdmin('listings'), wrap(async (req, res) => { await db.query(`UPDATE banners SET status='draft' WHERE id=$1`, [req.params.id]); res.json({ ok: true }); }));
router.delete('/banners/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const old = (await db.query('DELETE FROM banners WHERE id=$1 RETURNING image_path,audio_path', [req.params.id])).rows[0];
  if (old) { media.removeMedia(old.image_path); media.removeMedia(old.audio_path); }
  await audit(req, 'banner_delete', 'banner', req.params.id); res.json({ ok: true });
}));

// ================= withdrawals: optional payment screenshot =================
router.post('/withdrawals/:id/paid', requireAdmin('withdrawals'), mem.single('proof'), wrap(async (req, res) => {
  let proofPath = null;
  if (req.file) proofPath = proofs.save(req.file.buffer, req.file.mimetype);
  try {
    const w = await wallet.processWithdrawal(req.params.id, 'paid', { adminId: req.admin.id, reference: req.body.reference, proofPath });
    await audit(req, 'withdrawal_paid', 'withdrawal', req.params.id, { reference: req.body.reference, proof: Boolean(proofPath) });
    res.json({ status: w.status });
  } catch (e) { if (proofPath) { try { fs.unlinkSync(proofs.fileFor(proofPath)); } catch { /* ignore */ } } throw e; }
}));
router.get('/withdrawals/:id/proof', requireAdmin('read'), wrap(async (req, res) => {
  const w = (await db.query('SELECT proof_path FROM withdrawals WHERE id=$1 AND proof_path IS NOT NULL', [req.params.id])).rows[0];
  if (!w) throw new AppError('No screenshot', 404);
  res.sendFile(proofs.fileFor(w.proof_path));
}));

// ================= legal pages =================
router.get('/legal-pages', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT slug,title,summary,body,sort_order,published,updated_at FROM legal_pages ORDER BY sort_order')).rows)));
router.put('/legal-pages/:slug', requireAdmin('*'), wrap(async (req, res) => {
  if (!/^[a-z0-9-]{2,60}$/.test(req.params.slug)) throw new AppError('Slug may contain a-z, 0-9 and dashes');
  const b = req.body || {}; if (!b.title || !b.body) throw new AppError('Title and text are required');
  await db.query(`INSERT INTO legal_pages(slug,title,summary,body,sort_order,published) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slug) DO UPDATE SET title=EXCLUDED.title,summary=EXCLUDED.summary,body=EXCLUDED.body,sort_order=EXCLUDED.sort_order,published=EXCLUDED.published,updated_at=now()`,
    [req.params.slug, String(b.title).slice(0, 120), String(b.summary || '').slice(0, 240), String(b.body).slice(0, 60000), parseInt(b.sort_order, 10) || 100, bool(b.published, true)]);
  await audit(req, 'legal_page_save', 'legal_page', req.params.slug); res.json({ ok: true });
}));
router.delete('/legal-pages/:slug', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM legal_pages WHERE slug=$1', [req.params.slug]); res.json({ ok: true }); }));

// ================= full CSV exports (admin) =================
router.get('/export-full/:what', requireAdmin('export'), wrap(async (req, res) => {
  const w = req.params.what; const p = []; let rows;
  const range = (col) => { let s = ''; if (req.query.from) { p.push(req.query.from); s += ` AND ${col} >= $${p.length}::date`; } if (req.query.to) { p.push(req.query.to); s += ` AND ${col} < ($${p.length}::date + 1)`; } return s; };
  if (w === 'listings') {
    let st = ''; if (req.query.status) { p.push(req.query.status); st = ` AND l.status=$${p.length}`; }
    const fields = (await db.query(`SELECT field_key,label FROM listing_fields WHERE NOT system ORDER BY sort_order`)).rows;
    const r = (await db.query(`SELECT l.listing_code,u.email AS seller_account_email,u.full_name AS seller_name,l.category_code,l.service_name,l.contact_email AS service_email,l.first_name,l.surname,l.service_created_at,l.price,l.status,l.rejection_reason,l.source,l.created_at,l.paid_at,l.extra,
        (SELECT file_path FROM listing_attachments a WHERE a.listing_id=l.id AND is_primary LIMIT 1) AS screenshot FROM listings l JOIN users u ON u.id=l.user_id WHERE TRUE${st}${range('l.created_at')} ORDER BY l.created_at DESC`, p)).rows;
    rows = r.map(({ extra, screenshot, ...o }) => ({ ...o, ...Object.fromEntries(fields.map((f) => [f.label, (extra || {})[f.field_key] ?? ''])), screenshot_url: screenshot ? `${config.websiteUrl}/api/admin/files/${path.basename(screenshot)}` : '' }));
  } else if (w === 'withdrawals') {
    rows = (await db.query(`SELECT w.order_id,w.withdrawal_code,u.email,u.full_name,b.method,b.masked AS account,w.amount,w.fee,w.gst_amount,w.net_amount,w.status,w.payment_reference,w.created_at,w.paid_at FROM withdrawals w JOIN users u ON u.id=w.user_id JOIN bank_accounts b ON b.id=w.bank_account_id WHERE TRUE${range('w.created_at')} ORDER BY w.created_at DESC`, p)).rows;
  } else if (w === 'giftcards') {
    rows = (await db.query(`SELECT o.order_code,u.email,o.card_name,o.quantity,o.unit_price,o.subtotal,o.gst_percent,o.gst_amount,o.total,o.status,o.provider,o.created_at,o.fulfilled_at FROM gift_card_orders o JOIN users u ON u.id=o.user_id WHERE TRUE${range('o.created_at')} ORDER BY o.created_at DESC`, p)).rows;
  } else if (w === 'users') {
    rows = (await db.query(`SELECT u.email,u.full_name,u.status,u.auth_provider,u.email_verified,u.created_at,COALESCE(wl.available,0) AS available,COALESCE(wl.hold,0) AS hold FROM users u LEFT JOIN wallets wl ON wl.user_id=u.id WHERE TRUE${range('u.created_at')} ORDER BY u.created_at DESC`, p)).rows;
  } else throw new AppError('Unknown export');
  await audit(req, 'export_full', w, null, { rows: rows.length });
  res.set('content-type', 'text/csv; charset=utf-8').set('content-disposition', `attachment; filename=${w}-${new Date().toISOString().slice(0, 10)}.csv`).send(rows.length ? toCsv(rows) : 'no rows\n');
}));

// ================= bots: live status (helps diagnose "bot does not answer") =================
router.get('/bot-status', requireAdmin('read'), wrap(async (_req, res) => {
  const check = async (name, token) => {
    if (!token) return { name, configured: false };
    try {
      const me = await tg.api(token, 'getMe');
      const info = await tg.api(token, 'getWebhookInfo');
      return { name, configured: true, username: me.username, mode: config.bots.mode, webhook_url: info.url ? info.url.replace(/(\/telegram\/\w+\/)\w+/, '$1***') : null, pending: info.pending_update_count, last_error: info.last_error_message || null, last_error_at: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null, expected_webhook_host: new URL(config.websiteUrl).host, actual_webhook_host: info.url ? new URL(info.url).host : null };
    } catch (e) { return { name, configured: true, error: e.message }; }
  };
  res.json({ website_url: config.websiteUrl, seller: await check('seller', config.bots.sellerToken), support: await check('support', config.bots.supportToken), notifier: config.notifier.token ? await tg.api(config.notifier.token, 'getMe').then((m) => ({ name: 'notifier', configured: true, username: m.username })).catch((e) => ({ name: 'notifier', configured: true, error: e.message })) : { name: 'notifier', configured: false } });
}));
router.get('/presence', requireAdmin('read'), wrap(async (_req, res) => res.json({ online: await require('../services/support').adminsOnline() })));

module.exports = router;
