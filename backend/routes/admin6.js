'use strict';
// Admin routes, release 1.9: team pages, live chat inbox, sign-in options, site identity, Firebase status.
const router = require('express').Router();
const multer = require('multer');
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const media = require('../services/media');
const team = require('../services/team');
const chat = require('../services/liveChat');
const fbs = require('../services/firebase');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const disk = multer({ storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, media.tmpDir()), filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`) }), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const id = (req) => parseInt(req.params.id, 10);

// ---- team ----
router.get('/team', requireAdmin('read'), wrap(async (req, res) => res.json(await team.list({ publishedOnly: false, q: req.query.q, department: req.query.department, page: req.query.page, per: 50 }))));
router.post('/team', requireAdmin('*'), wrap(async (req, res) => { const r = await team.save(null, req.body || {}); await audit(req, 'team_create', 'team', r.id); res.json(r); }));
router.put('/team/:id', requireAdmin('*'), wrap(async (req, res) => { const r = await team.save(id(req), req.body || {}); await audit(req, 'team_update', 'team', r.id); res.json(r); }));
router.delete('/team/:id', requireAdmin('*'), wrap(async (req, res) => { await team.remove(id(req)); await audit(req, 'team_delete', 'team', req.params.id); res.json({ ok: true }); }));
router.post('/team-publish', requireAdmin('*'), wrap(async (req, res) => { const n = await team.bulkPublish((req.body || {}).ids, (req.body || {}).published); await audit(req, 'team_publish', 'team', null, { n }); res.json({ updated: n }); }));
router.post('/team/:id/photo', requireAdmin('*'), disk.single('file'), wrap(async (req, res) => { if (!req.file) return res.status(400).json({ error: 'Choose a photo' }); const r = await team.setPhoto(id(req), req.file); await audit(req, 'team_photo', 'team', req.params.id); res.json(r); }));
router.delete('/team/:id/photo', requireAdmin('*'), wrap(async (req, res) => { await team.clearPhoto(id(req)); res.json({ ok: true }); }));

// ---- live chat ----
router.get('/livechat-settings', requireAdmin('read'), wrap(async (_req, res) => res.json(await chat.settings())));
router.put('/livechat-settings', requireAdmin('*'), wrap(async (req, res) => { const r = await chat.saveSettings(req.body || {}); await audit(req, 'livechat_settings', 'settings', null); res.json(r); }));
router.get('/livechat', requireAdmin('read'), wrap(async (req, res) => res.json({ rows: await chat.adminList(req.query.status, req.query.page) })));
router.get('/livechat/:id', requireAdmin('read'), wrap(async (req, res) => res.json(await chat.adminGet(id(req)))));
router.post('/livechat/:id/reply', requireAdmin('*'), wrap(async (req, res) => { await chat.adminReply(id(req), (req.body || {}).body); res.json(await chat.adminGet(id(req))); }));
router.post('/livechat/:id/status', requireAdmin('*'), wrap(async (req, res) => { await chat.adminSetStatus(id(req), (req.body || {}).status); res.json({ ok: true }); }));
router.delete('/livechat/:id', requireAdmin('*'), wrap(async (req, res) => { await chat.adminDelete(id(req)); await audit(req, 'livechat_delete', 'livechat', req.params.id); res.json({ ok: true }); }));

// ---- sign-in options + site identity ----
const SITE_KEYS = { supported_by_enabled: false, supported_by_label: 'Supported by', supported_by_names: '', made_in_india: true, presented_by: 'Clickdev Inc.' };
async function siteSettings() { const o = {}; for (const [k, v] of Object.entries(SITE_KEYS)) o[k] = await db.getSetting(k, v); return o; }
router.get('/signin-options', requireAdmin('read'), wrap(async (_req, res) => res.json({ phone_otp_mode: await db.getSetting('phone_otp_mode', 'off'), firebase: fbs.status(), site: await siteSettings() })));
router.put('/signin-options', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {};
  if (b.phone_otp_mode !== undefined) { if (!['off', 'register', 'login'].includes(b.phone_otp_mode)) return res.status(400).json({ error: 'Invalid option' }); await db.setSetting('phone_otp_mode', b.phone_otp_mode); }
  const s = b.site || {};
  if (s.supported_by_enabled !== undefined) await db.setSetting('supported_by_enabled', s.supported_by_enabled === true || s.supported_by_enabled === 'true');
  if (s.supported_by_label !== undefined) await db.setSetting('supported_by_label', String(s.supported_by_label).slice(0, 40));
  if (s.supported_by_names !== undefined) await db.setSetting('supported_by_names', String(s.supported_by_names).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8).join(', ').slice(0, 200));
  if (s.made_in_india !== undefined) await db.setSetting('made_in_india', s.made_in_india === true || s.made_in_india === 'true');
  if (s.presented_by !== undefined) await db.setSetting('presented_by', String(s.presented_by).slice(0, 60));
  await audit(req, 'signin_options', 'settings', null, {}); res.json({ phone_otp_mode: await db.getSetting('phone_otp_mode', 'off'), firebase: fbs.status(), site: await siteSettings() });
}));
module.exports = router; module.exports.siteSettings = siteSettings;
