'use strict';
// Authenticated routes, release 1.2: giveaways, leaderboard, prizes, profile photo, UPI check, payout accounts with verification state.
const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const db = require('../db');
const { requireUser } = require('../middleware/auth');
const wallet = require('../services/wallet');
const features = require('../services/features');
const giveaways = require('../services/giveaways');
const proofs = require('../services/proofs');
const upi = require('../services/upi');
const { AppError } = wallet;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(['/giveaways', '/my-prizes'], wrap(async (_req, res, next) => (await features.isEnabled('giveaways') ? next() : res.status(403).json({ error: 'This feature is currently disabled' }))));
router.use('/leaderboard', wrap(async (_req, res, next) => (await features.isEnabled('leaderboard') ? next() : res.status(403).json({ error: 'This feature is currently disabled' }))));

router.get('/giveaways', requireUser, wrap(async (req, res) => res.json(await giveaways.listActive(req.user.id))));
router.get('/giveaways/:code', requireUser, wrap(async (req, res) => res.json(await giveaways.detail(req.params.code, req.user.id))));
router.get('/leaderboard', requireUser, wrap(async (req, res) => res.json(await giveaways.leaderboard(['day', 'week', 'month', 'all'].includes(req.query.period) ? req.query.period : 'week', req.user.id))));

router.get('/my-prizes', requireUser, wrap(async (req, res) => res.json(await giveaways.myPrizes(req.user.id))));
router.post('/my-prizes/:code', requireUser, upload.single('photo'), wrap(async (req, res) => {
  let photo = null;
  if (req.file) photo = proofs.save(req.file.buffer, req.file.mimetype);
  let details = {}; try { details = typeof req.body.details === 'string' ? JSON.parse(req.body.details) : (req.body.details || {}); } catch { throw new AppError('Details are not valid'); }
  try { res.json(await giveaways.submitDetails(req.user.id, req.params.code, details, photo)); } catch (e) { if (photo) { try { fs.unlinkSync(proofs.fileFor(photo)); } catch { /* ignore */ } } throw e; }
}));
router.post('/my-prizes/:code/decline', requireUser, wrap(async (req, res) => res.json(await giveaways.decline(req.user.id, req.params.code, req.body.reason))));
router.post('/my-prizes/:code/received', requireUser, wrap(async (req, res) => res.json(await giveaways.confirmReceived(req.user.id, req.params.code))));
router.get('/my-prizes/:code/photo', requireUser, wrap(async (req, res) => {
  const w = (await db.query('SELECT photo_path FROM giveaway_winners WHERE code=$1 AND user_id=$2 AND photo_path IS NOT NULL', [req.params.code, req.user.id])).rows[0];
  if (!w) throw new AppError('No photo', 404);
  res.set('Cache-Control', 'private, max-age=300').sendFile(proofs.fileFor(w.photo_path));
}));

// ---- profile ----
router.get('/profile', requireUser, wrap(async (req, res) => {
  const u = (await db.query('SELECT id,full_name,email,phone,email_verified,created_at,(avatar_path IS NOT NULL) has_avatar FROM users WHERE id=$1', [req.user.id])).rows[0];
  const stats = (await db.query(`SELECT count(*) FILTER (WHERE status IN ('approved','paid')) approved, count(*) total FROM listings WHERE user_id=$1`, [req.user.id])).rows[0];
  res.json({ ...u, listings_total: Number(stats.total), listings_approved: Number(stats.approved) });
}));
router.post('/profile', requireUser, wrap(async (req, res) => {
  const name = String(req.body.full_name || '').trim(); const phone = String(req.body.phone || '').trim();
  if (name.length < 2 || name.length > 80) throw new AppError('Name must be 2-80 characters');
  if (phone && !/^[+0-9 -]{7,20}$/.test(phone)) throw new AppError('Phone number is not valid');
  await db.query('UPDATE users SET full_name=$2, phone=$3, updated_at=now() WHERE id=$1', [req.user.id, name, phone || null]);
  res.json({ ok: true });
}));
router.post('/profile/avatar', requireUser, upload.single('photo'), wrap(async (req, res) => {
  if (!req.file) throw new AppError('Choose a photo');
  const path = proofs.save(req.file.buffer, req.file.mimetype);
  const old = (await db.query('SELECT avatar_path FROM users WHERE id=$1', [req.user.id])).rows[0];
  await db.query('UPDATE users SET avatar_path=$2, updated_at=now() WHERE id=$1', [req.user.id, path]);
  if (old && old.avatar_path) { try { fs.unlinkSync(proofs.fileFor(old.avatar_path)); } catch { /* ignore */ } }
  res.json({ ok: true });
}));
router.get('/profile/avatar', requireUser, wrap(async (req, res) => {
  const u = (await db.query('SELECT avatar_path FROM users WHERE id=$1 AND avatar_path IS NOT NULL', [req.user.id])).rows[0];
  if (!u) throw new AppError('No photo', 404);
  res.set('Cache-Control', 'private, max-age=60').sendFile(proofs.fileFor(u.avatar_path));
}));

// ---- payout accounts ----
router.get('/payout-accounts', requireUser, wrap(async (req, res) => res.json((await db.query('SELECT id,method,holder_name,masked,verified_name,verify_status FROM bank_accounts WHERE user_id=$1 ORDER BY created_at', [req.user.id])).rows)));
router.post('/payout/verify-upi', requireUser, wrap(async (req, res) => res.json(await upi.verify(req.body.upi))));

module.exports = router;
