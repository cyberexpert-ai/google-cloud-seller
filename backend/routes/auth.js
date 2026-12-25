'use strict';
const router = require('express').Router();
const argon2 = require('argon2');
const db = require('../db');
const config = require('../../config');
const auth = require('../services/auth');
const { requireUser } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');
const { verifyInitData } = require('../services/telegramAuth');
const { sha256, randomToken } = require('../services/crypto');
const { AppError } = require('../services/wallet');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cookieOpts = { httpOnly: true, secure: config.isProd, sameSite: 'lax', path: '/', maxAge: 7 * 86400 * 1000 };

async function startSession(req, res, userId) {
  const s = await auth.createSession({ userId }, req);
  res.cookie('finzo_sid', s.token, cookieOpts);
  return s.csrf;
}

router.post('/register', authLimiter, wrap(async (req, res) => {
  const u = await auth.register(req.body || {});
  const csrf = await startSession(req, res, u.id);
  res.status(201).json({ user: u, csrf });
}));

router.get('/verify', wrap(async (req, res) => { await auth.verifyEmail(req.query.token); res.redirect('/app#/dashboard?verified=1'); }));

router.post('/login', authLimiter, wrap(async (req, res) => {
  const u = await auth.login(req.body.email, req.body.password, req.ip);
  const csrf = await startSession(req, res, u.id);
  res.json({ user: { id: u.id, full_name: u.full_name, email: u.email }, csrf });
}));

router.post('/logout', wrap(async (req, res) => {
  if (req.session) await db.query('DELETE FROM user_sessions WHERE id=$1', [req.session.id]);
  res.clearCookie('finzo_sid'); res.json({ ok: true });
}));

router.post('/forgot', authLimiter, wrap(async (req, res) => { await auth.forgotPassword(req.body.email); res.json({ ok: true }); }));
router.post('/reset', authLimiter, wrap(async (req, res) => { await auth.resetPassword(req.body.token, req.body.password, req.body.confirmPassword); res.json({ ok: true }); }));

router.get('/me', wrap(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const tg = (await db.query('SELECT telegram_id, username FROM telegram_accounts WHERE user_id=$1', [req.user.id])).rows[0] || null;
  res.json({ user: req.user, telegram: tg, csrf: req.session.csrf_token });
}));

router.post('/change-password', requireUser, wrap(async (req, res) => {
  const u = (await db.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id])).rows[0];
  if (!(await argon2.verify(u.password_hash, req.body.currentPassword || ''))) throw new AppError('Current password is wrong', 401);
  if (req.body.newPassword !== req.body.confirmPassword) throw new AppError('Passwords do not match');
  const { register } = auth; void register;
  const hash = await auth.hash(req.body.newPassword);
  await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [req.user.id, hash]);
  await db.query('DELETE FROM user_sessions WHERE user_id=$1 AND id<>$2', [req.user.id, req.session.id]);
  res.json({ ok: true });
}));

router.post('/request-deletion', requireUser, wrap(async (req, res) => {
  await db.query(`UPDATE users SET status='deletion_requested' WHERE id=$1`, [req.user.id]);
  await db.query(`INSERT INTO user_activity_logs(user_id,action,ip) VALUES ($1,'deletion_requested',$2)`, [req.user.id, req.ip]);
  res.clearCookie('finzo_sid'); await db.query('DELETE FROM user_sessions WHERE user_id=$1', [req.user.id]);
  res.json({ ok: true });
}));

// ---- Telegram Mini App ----
// 1) Sign in with initData if this Telegram account is already linked.
router.post('/telegram', authLimiter, wrap(async (req, res) => {
  let tgUser;
  try { tgUser = verifyInitData(req.body.initData, config.bots.sellerToken); } catch (e) { throw new AppError('Telegram verification failed', 401); }
  const link = (await db.query('SELECT user_id FROM telegram_accounts WHERE telegram_id=$1', [tgUser.id])).rows[0];
  if (!link) return res.status(404).json({ error: 'not_linked', message: 'Log in with email once, then link Telegram from Profile.' });
  const u = (await db.query('SELECT id,status,full_name,email FROM users WHERE id=$1', [link.user_id])).rows[0];
  if (u.status !== 'active') throw new AppError(`Account ${u.status}`, 403);
  const csrf = await startSession(req, res, u.id);
  res.json({ user: { id: u.id, full_name: u.full_name, email: u.email }, csrf });
}));

// 2) Link while logged in on web: the Telegram ID comes ONLY from verified initData.
router.post('/telegram/link', requireUser, wrap(async (req, res) => {
  let tgUser;
  try { tgUser = verifyInitData(req.body.initData, config.bots.sellerToken); } catch (e) { throw new AppError('Telegram verification failed', 401); }
  try {
    await db.query('INSERT INTO telegram_accounts(user_id,telegram_id,username,first_name) VALUES ($1,$2,$3,$4)', [req.user.id, tgUser.id, tgUser.username || null, tgUser.first_name || null]);
  } catch (e) { if (e.code === '23505') throw new AppError('This Telegram account or website account is already linked', 409); throw e; }
  res.json({ ok: true });
}));

// 3) Link code for the bot: website generates a one-time code, user sends /link CODE to the bot.
router.post('/telegram/link-code', requireUser, wrap(async (req, res) => {
  const code = randomToken(4).toUpperCase();
  await db.query(`INSERT INTO email_verifications(user_id,purpose,token_hash,expires_at) VALUES ($1,'telegram_link',$2,now()+interval '10 minutes')`, [req.user.id, sha256(code)]);
  res.json({ code, expires_in: 600 });
}));

router.delete('/telegram/link', requireUser, wrap(async (req, res) => {
  await db.query('DELETE FROM telegram_accounts WHERE user_id=$1', [req.user.id]); res.json({ ok: true });
}));

module.exports = router;
