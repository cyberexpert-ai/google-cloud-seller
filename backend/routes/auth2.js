'use strict';
// Firebase sign-in + Telegram auto-link. Mounted on /api/auth next to the original auth router.
const router = require('express').Router();
const config = require('../../config');
const auth = require('../services/auth');
const db = require('../db');
const { requireUser } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');
const { signInWithFirebase } = require('../services/firebaseAuth');
const telegramLink = require('../services/telegramLink');
const { verifyInitData } = require('../services/telegramAuth');
const { AppError } = require('../services/wallet');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cookieOpts = { httpOnly: true, secure: config.isProd, sameSite: 'lax', path: '/', maxAge: 7 * 86400 * 1000 };

router.post('/firebase', authLimiter, wrap(async (req, res) => {
  const b = req.body || {};
  const r = await signInWithFirebase({ idToken: b.idToken, ref: b.ref, tgToken: b.tgToken, fullName: b.fullName });
  const s = await auth.createSession({ userId: r.user.id }, req);
  res.cookie('finzo_sid', s.token, cookieOpts);
  await db.query(`INSERT INTO user_activity_logs(user_id,action,ip) VALUES ($1,$2,$3)`, [r.user.id, r.created ? 'register_firebase' : 'login_firebase', req.ip]);
  // Mini App: link the Telegram account automatically from verified initData
  let telegram = r.telegram;
  if (b.initData) {
    try {
      const tgUser = verifyInitData(b.initData, config.bots.sellerToken);
      await db.query('INSERT INTO telegram_accounts(user_id,telegram_id,username,first_name) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [r.user.id, tgUser.id, tgUser.username || null, tgUser.first_name || null]);
      telegram = { linked: true };
    } catch { /* invalid or already linked: ignore, user can link later */ }
  }
  res.json({ user: r.user, csrf: s.csrf, created: r.created, telegram });
}));

// After any login the website calls this with the token from the bot's "Create account" link.
router.post('/telegram/claim', requireUser, wrap(async (req, res) => {
  const r = await telegramLink.claim(req.user.id, req.body && req.body.token);
  res.json(r);
}));

// One-tap link from the website to the bot: t.me/<bot>?start=link_<CODE>
router.post('/telegram/link-url', requireUser, wrap(async (req, res) => {
  if (!config.bots.sellerUsername) throw new AppError('Seller bot username is not configured', 503);
  const { randomToken, sha256 } = require('../services/crypto');
  const code = randomToken(4).toUpperCase();
  await db.query(`INSERT INTO email_verifications(user_id,purpose,token_hash,expires_at) VALUES ($1,'telegram_link',$2,now()+interval '10 minutes')`, [req.user.id, sha256(code)]);
  res.json({ url: `https://t.me/${config.bots.sellerUsername}?start=link_${code}`, code, expires_in: 600 });
}));

module.exports = router;
