'use strict';
// Release 1.9 public routes (no login): live chat, team data, site settings.
const router = require('express').Router();
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const chat = require('../services/liveChat');
const team = require('../services/team');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const COOKIE = 'zv_chat';
const ipHash = (req) => crypto.createHash('sha256').update(String(req.ip || '') + (process.env.SESSION_SECRET || '')).digest('hex').slice(0, 32);
const limiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, slow down' } });
const sendLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try again later.' } });
const cookieOf = (req) => { const m = /(?:^|;\s*)zv_chat=([A-Za-z0-9_-]{20,64})/.exec(req.headers.cookie || ''); return m ? m[1] : null; };
// loadSession runs before every /api route: a logged-in user's chat follows the account, a guest's follows the cookie.
async function who(req) { return req.user ? req.user.id : null; }

router.get('/livechat', limiter, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await chat.state({ userId: await who(req), token: cookieOf(req), after: parseInt(req.query.after, 10) || 0 }));
}));
router.post('/livechat/message', sendLimiter, wrap(async (req, res) => {
  const b = req.body || {}; const r = await chat.send({ userId: await who(req), token: cookieOf(req), ipHash: ipHash(req), body: b.body, name: b.name, contact: b.contact });
  if (r.token) res.cookie(COOKIE, r.token, { httpOnly: true, sameSite: 'lax', secure: req.secure || process.env.NODE_ENV === 'production', maxAge: 30 * 864e5, path: '/' });
  res.json({ ok: true, messages: r.messages });
}));
router.post('/livechat/close', limiter, wrap(async (req, res) => { res.json({ ok: await chat.close({ userId: await who(req), token: cookieOf(req) }) }); }));

router.get('/public/team', limiter, wrap(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  res.json(await team.list({ publishedOnly: true, q: req.query.q, department: req.query.department, page: req.query.page, per: 60 }));
}));
router.get('/public/landing-blocks', limiter, wrap(async (req, res) => {
  const b = await require('../services/brand').get(); const page = Math.min(200, Math.max(1, parseInt(req.query.page, 10) || 1));
  res.set('Cache-Control', 'public, max-age=120'); res.json(await require('../services/landingBlocks').chunk(b.name, page));
}));
module.exports = router;
