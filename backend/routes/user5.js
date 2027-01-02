'use strict';
// Authenticated routes, release 1.8 (mounted first): rejection screenshots, WhatsApp link, AI assistant.
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { requireUser } = require('../middleware/auth');
const wallet = require('../services/wallet');
const { AppError } = wallet;
const media = require('../services/media');
const wa = require('../services/whatsapp');
const ai = require('../services/aiAssistant');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const UUID = /^[0-9a-f-]{36}$/i;

// ---- rejection screenshot: add "proof_url" to the user's own rows ----
const KINDS = { '/listings': ['listing', 'listings', 'listing_code'], '/withdrawals': ['withdrawal', 'withdrawals', 'withdrawal_code'], '/giftwd': ['gift_withdrawal', 'gift_withdrawals', 'withdrawal_code'] };
for (const [p, [kind, table, codeCol]] of Object.entries(KINDS)) {
  router.get(p, requireUser, (req, res, next) => {
    const orig = res.json.bind(res);
    res.json = (data) => {
      const rows = Array.isArray(data) ? data : (data && Array.isArray(data.rows) ? data.rows : null);
      if (!rows || !rows.length) return orig(data);
      db.query(`SELECT p.ref_id, t.${codeCol} AS code FROM rejection_proofs p JOIN ${table} t ON t.id=p.ref_id WHERE p.kind=$1 AND t.user_id=$2`, [kind, req.user.id])
        .then((r) => { const byId = new Map(r.rows.map((x) => [x.ref_id, x.code])); const byCode = new Set(r.rows.map((x) => x.code));
          rows.forEach((row) => { const code = row.code || row[codeCol]; if ((row.id && byId.has(row.id)) || (code && byCode.has(code))) row.proof_url = `/api/rejection-proof/${kind}/${row.id && byId.has(row.id) ? row.id : r.rows.find((x) => x.code === code).ref_id}`; });
          orig(data); })
        .catch(() => orig(data));
      return res;
    };
    next();
  });
}
router.get('/listings/:id', requireUser, (req, res, next) => {
  if (!UUID.test(req.params.id)) return next();
  const orig = res.json.bind(res);
  res.json = (data) => {
    if (!data || typeof data !== 'object' || data.id !== req.params.id) return orig(data);
    db.query(`SELECT 1 FROM rejection_proofs p JOIN listings l ON l.id=p.ref_id WHERE p.kind='listing' AND p.ref_id=$1 AND l.user_id=$2`, [data.id, req.user.id])
      .then((r) => { if (r.rowCount) data.proof_url = `/api/rejection-proof/listing/${data.id}`; orig(data); }).catch(() => orig(data));
    return res;
  };
  next();
});
router.get('/rejection-proof/:kind/:id', requireUser, wrap(async (req, res) => {
  const t = { listing: 'listings', withdrawal: 'withdrawals', gift_withdrawal: 'gift_withdrawals' }[req.params.kind];
  if (!t || !UUID.test(req.params.id)) throw new AppError('Not found', 404);
  const r = (await db.query(`SELECT p.file_path FROM rejection_proofs p JOIN ${t} x ON x.id=p.ref_id WHERE p.kind=$1 AND p.ref_id=$2 AND x.user_id=$3`, [req.params.kind, req.params.id, req.user.id])).rows[0];
  if (!r) throw new AppError('Not found', 404);
  res.set('Cache-Control', 'private, no-store'); res.sendFile(media.fileFor(r.file_path));
}));

// ---- WhatsApp (404 everywhere unless configured) ----
router.get('/whatsapp', requireUser, wrap(async (req, res) => {
  const info = await wa.publicInfo(); if (!info) throw new AppError('Not found', 404);
  const l = (await db.query('SELECT wa_id FROM whatsapp_links WHERE user_id=$1', [req.user.id])).rows[0];
  res.json({ ...info, linked: Boolean(l), masked: l ? `+${l.wa_id.slice(0, 2)}******${l.wa_id.slice(-2)}` : null });
}));
router.post('/whatsapp/link-code', requireUser, rateLimit({ windowMs: 3600_000, limit: 10, validate: false, keyGenerator: (r) => r.user.id }), wrap(async (req, res) => {
  const info = await wa.publicInfo(); if (!info) throw new AppError('Not found', 404);
  const code = await wa.makeLinkCode(req.user.id);
  res.json({ code, minutes: 15, link: info.number ? `https://wa.me/${info.number}?text=${encodeURIComponent(code)}` : null });
}));
router.delete('/whatsapp', requireUser, wrap(async (req, res) => { await db.query('DELETE FROM whatsapp_links WHERE user_id=$1', [req.user.id]); res.json({ ok: true }); }));

// ---- AI assistant ----
const aiLimit = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false, validate: false, message: { error: 'Slow down a little and try again in a minute.' } });
router.get('/ai/history', requireUser, wrap(async (req, res) => { if (!(await ai.publicInfo())) throw new AppError('Not found', 404); res.set('Cache-Control', 'no-store'); res.json(await ai.history(req.user.id)); }));
router.delete('/ai/history', requireUser, wrap(async (req, res) => { await ai.clearHistory(req.user.id); res.json({ ok: true }); }));
router.post('/ai/chat', aiLimit, wrap(async (req, res) => {
  const userId = req.user ? req.user.id : null;
  let history = req.body && req.body.history;
  if (userId) history = await ai.history(userId);
  res.set('Cache-Control', 'no-store');
  try { res.json(await ai.chat({ userId, ip: req.ip, message: req.body && req.body.message, history })); }
  catch (e) {
    if (e instanceof AppError) throw e;
    console.error('[ai] unexpected failure:', e && e.stack || e); // real cause goes to the log, the visitor gets a calm message
    throw new AppError('The assistant is having trouble right now. Please try again, or use live chat.', 503);
  }
}));
module.exports = router;
