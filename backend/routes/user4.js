'use strict';
// Authenticated routes, release 1.4: gift card withdrawal and IFSC lookup.
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { requireUser } = require('../middleware/auth');
const gw = require('../services/giftWithdrawals');
const ifsc = require('../services/ifsc');
const wallet = require('../services/wallet');
const { AppError } = wallet;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const postLimit = rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => (req.user ? req.user.id : req.ip), validate: false, message: { error: 'Too many requests, try again later' } });
const ifscLimit = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => (req.user ? req.user.id : req.ip), validate: false, message: { error: 'Too many lookups, try again shortly' } });

router.get('/dashboard2', requireUser, wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await require('../services/dashboards').forUser(req.user.id)); }));
router.get('/statement.csv', requireUser, wrap(async (req, res) => {
  const rows = (await require('../db').query(`SELECT created_at, type, amount, reference, status FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5000`, [req.user.id])).rows;
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="statement.csv"', 'Cache-Control': 'no-store' });
  res.send(require('../services/csv').toCsv(rows.length ? rows : [{ created_at: '', type: '', amount: '', reference: '', status: '' }]));
}));
router.get('/giftwd/options', requireUser, wrap(async (req, res) => res.json(await gw.options(req.user.id))));
router.post('/giftwd/quote', requireUser, wrap(async (req, res) => { const q = await gw.quote(req.body?.productId, req.body?.quantity || 1, req.body?.amount); res.json({ value: q.value, fee: q.fee, total: q.total, min: q.settings.min, max: q.settings.max }); }));
router.post('/giftwd', requireUser, postLimit, wrap(async (req, res) => {
  const key = String(req.get('Idempotency-Key') || '').slice(0, 80) || null;
  res.status(201).json(await gw.request(req.user.id, req.body?.productId, req.body?.quantity || 1, key, req.body?.amount));
}));
router.get('/giftwd', requireUser, wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await gw.listForUser(req.user.id)); }));

router.get('/ifsc/:code', requireUser, ifscLimit, wrap(async (req, res) => {
  const r = await ifsc.lookup(req.params.code);
  if (r.status === 'invalid') throw new AppError(r.message, 404);
  if (r.status === 'unavailable') return res.status(503).json({ error: r.message });
  res.json(r);
}));
module.exports = router;
