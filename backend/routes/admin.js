const router = require('express').Router();
const { query } = require('../db');
const { AppError } = require('../errors');
const { wrap, requireUser, requireAdmin } = require('../middleware/auth');
const admin = require('../services/admin');
const settings = require('../services/settings');
const listings = require('../services/listings');
const wallet = require('../services/wallet');
const users = require('../services/users');
const referrals = require('../services/referrals');
const channels = require('../services/channels');
const broadcast = require('../services/broadcast');
const support = require('../services/support');
const notify = require('../services/notify');
const audit = require('../services/audit');
const { toCsv } = require('../services/util');
const { LISTING } = require('../services/labels');
const v = require('../validators');

router.use(requireUser, requireAdmin); // authorization is always enforced on the server

const uid = (req) => { if (!v.isUuid(req.params.id)) throw new AppError('Not found', 404); return req.params.id; };

router.get('/stats', wrap(async (req, res) => res.json(await admin.stats())));
router.get('/reports/:period', wrap(async (req, res) => res.json({ rows: await admin.report(req.params.period === 'monthly' ? 'monthly' : 'daily') })));
router.get('/sync', wrap(async (req, res) => res.json(await admin.syncStatus())));
router.get('/audit', wrap(async (req, res) => res.json({ items: (await query('SELECT admin_telegram_id, action, target_type, target_id, details, created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT 100')).rows })));

// users
router.get('/users', wrap(async (req, res) => res.json({ items: await admin.searchUsers(req.query.q) })));
router.get('/users/:id', wrap(async (req, res) => res.json(await admin.userDetail(uid(req)))));
router.post('/users/:id/status', wrap(async (req, res) => { await users.setStatus(uid(req), req.body?.status, req.body?.reason, req.adminTg); res.json({ ok: true }); }));
router.post('/users/:id/adjust', wrap(async (req, res) => res.json({ wallet: await wallet.adminAdjust(uid(req), Number(req.body?.amount), req.body?.reason, req.adminTg) })));
router.post('/users/:id/message', wrap(async (req, res) => {
  const b = await broadcast.create({ adminTg: req.adminTg, kind: 'individual', targetUserId: uid(req), text: req.body?.text, contentType: 'text' });
  res.json(await broadcast.start(b.id, req.adminTg));
}));
router.post('/notes', wrap(async (req, res) => {
  if (!['user', 'listing'].includes(req.body?.target_type) || !v.isUuid(req.body?.target_id)) throw new AppError('Invalid note target');
  await admin.addNote(req.body.target_type, req.body.target_id, req.body.note, req.adminTg);
  res.json({ ok: true });
}));

// listings
router.get('/listings', wrap(async (req, res) => {
  const { page, pageSize } = v.pageParams(req.query, 20);
  const r = await listings.search({ exactStatus: req.query.status || undefined, q: req.query.q, type: req.query.type, source: req.query.source, page, pageSize });
  res.json({ items: r.items.map((l) => ({ ...listings.present(l), telegram_id: l.telegram_id, username: l.username })), total: r.total, page, pageSize });
}));
router.get('/listings/:id', wrap(async (req, res) => {
  const { row, attachments, history } = await listings.getOne(uid(req));
  const notes = (await query("SELECT note, admin_telegram_id, created_at FROM admin_notes WHERE target_type='listing' AND target_id=$1 ORDER BY created_at DESC", [row.id])).rows;
  res.json({ listing: { ...listings.present(row), admin_note: row.admin_note, user_id: row.user_id, telegram_id: row.telegram_id, username: row.username }, attachments, history, notes });
}));
router.post('/listings/:id/action', wrap(async (req, res) => {
  const b = req.body || {};
  const l = await listings.adminAction(uid(req), b.action, { amount: b.amount, reason: b.reason, note: b.note, adminTg: req.adminTg });
  res.json({ listing: listings.present(l) });
}));
router.get('/export/listings.csv', wrap(async (req, res) => {
  const r = await listings.search({ exactStatus: req.query.status || undefined, page: 1, pageSize: 20000 });
  res.type('text/csv').attachment('all-listings.csv').send(toCsv(r.items.map((l) => ({ listing_id: l.listing_code, telegram_id: l.telegram_id, project: l.project_name, category: l.category, status: LISTING[l.status], amount: l.payment_amount ?? '', created: l.created_at.toISOString() })), ['listing_id', 'telegram_id', 'project', 'category', 'status', 'amount', 'created']));
}));

// withdrawals
router.get('/withdrawals', wrap(async (req, res) => res.json({ items: await admin.listWithdrawals(req.query.status) })));
router.get('/withdrawals/:id', wrap(async (req, res) => res.json({ withdrawal: await admin.withdrawalDetail(uid(req), req.adminTg) })));
router.post('/withdrawals/:id/action', wrap(async (req, res) => { const w = await wallet.adminWithdrawalAction(uid(req), req.body?.action, { reference: req.body?.reference, reason: req.body?.reason, adminTg: req.adminTg }); res.json({ status: w.status }); }));
router.get('/export/payments.csv', wrap(async (req, res) => {
  const rows = await admin.listWithdrawals();
  res.type('text/csv').attachment('withdrawals.csv').send(toCsv(rows.map((w) => ({ telegram_id: w.telegram_id, amount: w.amount, fee: w.fee, net: w.net_amount, method: w.details_mask, status: w.status, reference: w.payment_reference || '', created: w.created_at.toISOString() })), ['telegram_id', 'amount', 'fee', 'net', 'method', 'status', 'reference', 'created']));
}));

// settings / pricing / referrals
router.get('/settings', wrap(async (req, res) => res.json({ settings: await settings.getAll() })));
router.put('/settings', wrap(async (req, res) => {
  const out = {};
  for (const [k, val] of Object.entries(req.body || {})) { out[k] = await settings.set(k, val); await audit.log(null, { adminTg: req.adminTg, action: 'setting_update', targetType: 'setting', targetId: k, details: { value: out[k] } }); }
  res.json({ updated: out });
}));
router.get('/pricing', wrap(async (req, res) => res.json({ rules: await admin.pricingRules() })));
router.post('/pricing', wrap(async (req, res) => res.json({ rule: await admin.upsertRule(req.body || {}, req.adminTg) })));
router.delete('/pricing/:id', wrap(async (req, res) => { await admin.deleteRule(uid(req), req.adminTg); res.json({ ok: true }); }));
router.get('/referral-rewards', wrap(async (req, res) => res.json({ items: (await query("SELECT r.id, r.amount, r.status, r.created_at, u.telegram_id FROM referral_rewards r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 100")).rows })));
router.post('/referral-rewards/:id/credit', wrap(async (req, res) => { await referrals.adminCreditReward(uid(req), req.adminTg); res.json({ ok: true }); }));

// channels
router.get('/channels', wrap(async (req, res) => res.json({ items: (await query('SELECT * FROM mandatory_channels ORDER BY position, created_at')).rows })));
router.post('/channels', wrap(async (req, res) => res.json({ channel: await channels.add({ ...req.body, adminTg: req.adminTg }) })));
router.put('/channels/:id', wrap(async (req, res) => res.json({ channel: await channels.update(uid(req), { ...req.body, adminTg: req.adminTg }) })));
router.delete('/channels/:id', wrap(async (req, res) => { await channels.remove(uid(req), req.adminTg); res.json({ ok: true }); }));

// tutorials
router.get('/tutorials', wrap(async (req, res) => res.json({ items: (await query('SELECT * FROM tutorials ORDER BY position')).rows })));
router.put('/tutorials/:slug', wrap(async (req, res) => res.json({ tutorial: await admin.updateTutorial(req.params.slug, req.body || {}, req.adminTg) })));

// broadcasts: create draft -> preview recipients -> explicit confirm
router.get('/broadcasts', wrap(async (req, res) => res.json({ items: await broadcast.list() })));
router.post('/broadcasts', wrap(async (req, res) => {
  const b = req.body || {};
  const row = await broadcast.create({ adminTg: req.adminTg, kind: b.kind, targetUserId: v.isUuid(b.target_user_id) ? b.target_user_id : null, contentType: b.content_type || 'text', text: b.text, mediaRef: b.media_url || null, buttons: b.buttons });
  res.json(await broadcast.preview(row.id));
}));
router.post('/broadcasts/:id/confirm', wrap(async (req, res) => res.json(await broadcast.start(uid(req), req.adminTg))));
router.post('/broadcasts/:id/cancel', wrap(async (req, res) => { await broadcast.cancel(uid(req)); res.json({ ok: true }); }));
router.get('/broadcasts/:id', wrap(async (req, res) => res.json({ broadcast: (await query('SELECT * FROM broadcasts WHERE id=$1', [uid(req)])).rows[0] })));

// support
router.get('/tickets', wrap(async (req, res) => res.json({ items: await support.listAll(req.query.status) })));
router.get('/tickets/:id', wrap(async (req, res) => res.json({ ticket: await support.getTicket(uid(req)) })));
router.post('/tickets/:id/reply', wrap(async (req, res) => { await support.adminReply(uid(req), req.body?.message, req.adminTg, { close: !!req.body?.close }); res.json({ ok: true }); }));

module.exports = router;
