'use strict';
// Authenticated routes added in this release (gift cards, live chat, dynamic sell form, GST-aware withdrawals).
// Mounted BEFORE routes/user.js, so the routes defined here take precedence over the older ones with the same path.
const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const db = require('../db');
const { requireUser } = require('../middleware/auth');
const listings = require('../services/listings');
const wallet = require('../services/wallet');
const giftcards = require('../services/giftcards');
const support = require('../services/support');
const features = require('../services/features');
const proofs = require('../services/proofs');
const { AppError } = wallet;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---- feature switches (admin can turn website sections/bot commands on and off) ----
const GATES = [[/^\/listings$/, 'sell', 'POST'], [/^\/bulk\/(preview|submit)/, 'bulk'], [/^\/gift-card/, 'giftcards'], [/^\/chat/, 'livechat'], [/^\/tickets/, 'support'],
  [/^\/referral/, 'referrals'], [/^\/tutorials/, 'tutorials'], [/^\/payout-accounts/, 'payout']];
router.use(wrap(async (req, res, next) => {
  for (const [re, key, method] of GATES) {
    if (re.test(req.path) && (!method || req.method === method) && !(await features.isEnabled(key))) return res.status(403).json({ error: 'This feature is currently disabled' });
  }
  next();
}));

// ---- sell: admin-defined fields ----
router.post('/listings', requireUser, upload.single('screenshot'), wrap(async (req, res) => {
  const b = req.body;
  let extra = null;
  if (b.extra) { try { extra = JSON.parse(b.extra); } catch { throw new AppError('Invalid extra fields'); } }
  const l = await listings.createListing(req.user.id, {
    categoryCode: b.category, email: b.email, firstName: b.firstName, surname: b.surname, serviceName: b.serviceName, description: b.description,
    serviceDate: b.serviceDate || null, extra, source: 'web', screenshot: req.file ? { buffer: req.file.buffer, mime: req.file.mimetype } : null,
  });
  res.status(201).json({ id: l.id, listing_code: l.listing_code, price: Number(l.price), status: l.status });
}));

// ---- withdrawals with GST + proof ----
router.get('/withdrawal-settings', requireUser, wrap(async (_req, res) => {
  const gst = await features.gstSettings();
  res.json({ min: await db.getSetting('min_withdrawal'), max: await db.getSetting('max_withdrawal'), fee: await db.getSetting('withdrawal_fee'), ...(await features.feeConfig()),
    processing_time: await db.getSetting('withdrawal_processing_time'), gst_percent: gst.onWithdrawal ? gst.percent : 0, methods: await db.getSetting('supported_payment_methods', ['bank', 'upi']) });
}));
router.get('/withdrawals', requireUser, wrap(async (req, res) => {
  const r = await db.query(`SELECT w.withdrawal_code,w.order_id,w.amount,w.fee,w.platform_fee,w.rbi_fee,w.gst_amount,w.net_amount,w.status,w.rejection_reason,w.payment_reference,w.created_at,w.paid_at,
      (w.proof_path IS NOT NULL) AS has_proof,b.masked,b.method FROM withdrawals w JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.user_id=$1 ORDER BY w.created_at DESC`, [req.user.id]);
  res.json(r.rows);
}));
router.get('/withdrawals/:code/proof', requireUser, wrap(async (req, res) => { // only the owner sees the screenshot
  const w = (await db.query('SELECT proof_path FROM withdrawals WHERE withdrawal_code=$1 AND user_id=$2 AND proof_path IS NOT NULL', [req.params.code, req.user.id])).rows[0];
  if (!w) throw new AppError('No payment screenshot for this withdrawal', 404);
  const f = proofs.fileFor(w.proof_path);
  if (!fs.existsSync(f)) throw new AppError('Screenshot file is no longer available', 404);
  res.set('Cache-Control', 'private, max-age=300').sendFile(f);
}));

// ---- gift cards ----
router.get('/gift-cards', requireUser, wrap(async (req, res) => res.json(await giftcards.catalog(req.user.id))));
router.get('/gift-cards/quote', requireUser, wrap(async (req, res) => {
  const q = await giftcards.quote(req.query.card, req.query.quantity);
  res.json({ quantity: q.quantity, unit_price: q.unit_price, subtotal: q.subtotal, provider_fee_percent: q.provider_fee_percent, provider_fee: q.provider_fee, gst_percent: q.gst_percent, gst_amount: q.gst_amount, total: q.total });
}));
router.post('/gift-cards/:id/buy', requireUser, wrap(async (req, res) => {
  const o = await giftcards.purchase(req.user.id, req.params.id, req.body.quantity, req.headers['idempotency-key'] || req.body.idempotencyKey);
  res.status(201).json(o);
}));
router.get('/gift-card-orders', requireUser, wrap(async (req, res) => res.json(await giftcards.listOrders(req.user.id))));

// ---- live chat (works even when no admin is online) ----
router.get('/chat', requireUser, wrap(async (req, res) => res.json(await support.chatMessages(req.user.id))));
router.post('/chat', requireUser, wrap(async (req, res) => res.status(201).json(await support.chatSend(req.user.id, req.body.body, 'web'))));

module.exports = router;
