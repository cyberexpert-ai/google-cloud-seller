const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const { AppError } = require('../errors');
const { wrap, requireUser, protectedGate } = require('../middleware/auth');
const settings = require('../services/settings');
const pricing = require('../services/pricing');
const wallet = require('../services/wallet');
const listings = require('../services/listings');
const referrals = require('../services/referrals');
const channels = require('../services/channels');
const support = require('../services/support');
const attachments = require('../services/attachments');
const users = require('../services/users');
const admin = require('../services/admin');
const { toCsv } = require('../services/util');
const { LISTING, WITHDRAWAL, TXN, TXN_STATUS } = require('../services/labels');
const v = require('../validators');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: attachments.MAX_BYTES, files: 1 } });
const submitLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many submissions. Try again later.' } });

router.use(requireUser);

// ---- open to any logged-in user (needed to show the gate) ----
router.get('/me', wrap(async (req, res) => {
  const st = await settings.getAll();
  const isAdm = await admin.isAdmin(req.user.telegram_id);
  const gate = isAdm ? { ok: true, enforced: false, channels: [] } : await channels.check(req.user);
  res.json({
    user: users.publicProfile(req.user), is_admin: isAdm, gate,
    maintenance: !!st.maintenance_mode,
    links: { bot: `https://t.me/${st.bot_username}`, support: `https://t.me/${st.support_username}`, support_username: st.support_username },
  });
}));
router.post('/channels/verify', wrap(async (req, res) => res.json(await channels.check(req.user, { force: true }))));

// ---- everything below is a protected feature ----
router.use(protectedGate);

router.get('/pricing', wrap(async (req, res) => {
  const st = await settings.getAll();
  res.json({ categories: await pricing.categories(), max_listing_age_days: st.max_listing_age_days, max_bulk_rows: st.max_bulk_rows, submissions_open: st.submissions_open });
}));
router.post('/listings/quote', wrap(async (req, res) => res.json(await listings.quote(req.body || {}))));

router.post('/uploads', submitLimit, upload.single('file'), wrap(async (req, res) => {
  if (!req.file) throw new AppError('Choose a screenshot to upload');
  res.json(await attachments.saveBuffer(req.user.id, req.file.buffer));
}));

router.post('/listings', submitLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const l = await listings.create({ userId: req.user.id, source: 'website', input: b, attachmentId: v.isUuid(b.attachment_id) ? b.attachment_id : null });
  res.json({ listing: listings.present(l) });
}));
router.post('/listings/bulk', submitLimit, upload.single('file'), wrap(async (req, res) => {
  let text = req.body?.text || '';
  if (req.file) {
    if (req.file.size > 200000) throw new AppError('CSV file is too large');
    text = req.file.buffer.toString('utf8');
  }
  res.json(await listings.createBulk({ userId: req.user.id, source: 'website', text }));
}));
router.get('/listings', wrap(async (req, res) => {
  const { page, pageSize } = v.pageParams(req.query);
  const r = await listings.search({ userId: req.user.id, status: req.query.status, q: req.query.q, type: ['single', 'bulk'].includes(req.query.type) ? req.query.type : undefined, page, pageSize });
  res.json({ items: r.items.map((l) => listings.present(l)), total: r.total, page, pageSize });
}));
router.get('/listings/:id', wrap(async (req, res) => {
  const { row, attachments: att, history } = await listings.getOne(req.params.id, { userId: req.user.id });
  res.json({ listing: listings.present(row), attachments: att, history: history.map((h) => ({ status: LISTING[h.to_status], at: h.created_at })) });
}));
router.get('/attachments/:id', wrap(async (req, res) => {
  if (!v.isUuid(req.params.id)) throw new AppError('Not found', 404);
  const { rows: [a] } = await query('SELECT * FROM listing_attachments WHERE id=$1', [req.params.id]);
  if (!a) throw new AppError('Not found', 404);
  if (a.user_id !== req.user.id && !(await admin.isAdmin(req.user.telegram_id))) throw new AppError('Not found', 404);
  const p = attachments.fullPath(a);
  if (!fs.existsSync(p)) throw new AppError('File missing', 404);
  res.set({ 'Content-Type': a.mime_type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline' });
  fs.createReadStream(p).pipe(res);
}));

router.get('/wallet', wrap(async (req, res) => {
  const st = await settings.getAll();
  res.json({ wallet: await wallet.getWallet(req.user.id), rules: { min_withdrawal: st.min_withdrawal, max_withdrawal: st.max_withdrawal, fee_flat: st.withdrawal_fee_flat, fee_percent: st.withdrawal_fee_percent, processing_time: st.withdrawal_processing_time } });
}));
router.get('/transactions', wrap(async (req, res) => {
  const { page, pageSize } = v.pageParams(req.query);
  const r = await wallet.listTransactions(req.user.id, { page, pageSize });
  res.json({ items: r.items.map((t) => ({ ...t, type_label: TXN[t.type], status_label: TXN_STATUS[t.status] })), total: r.total, page, pageSize });
}));
router.get('/payout-methods', wrap(async (req, res) => res.json({ items: await wallet.listPayoutMethods(req.user.id) })));
router.post('/payout-methods', wrap(async (req, res) => res.json({ method: await wallet.savePayoutMethod(req.user.id, req.body || {}) })));
router.delete('/payout-methods/:id', wrap(async (req, res) => { if (!v.isUuid(req.params.id)) throw new AppError('Not found', 404); await wallet.deletePayoutMethod(req.user.id, req.params.id); res.json({ ok: true }); }));
router.post('/withdrawals', rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, message: { error: 'Too many requests' } }), wrap(async (req, res) => {
  const b = req.body || {};
  if (!v.isUuid(b.payout_method_id)) throw new AppError('Choose a payout method');
  const w = await wallet.requestWithdrawal({ userId: req.user.id, amount: b.amount, payoutMethodId: b.payout_method_id });
  res.json({ withdrawal: { id: w.id, amount: Number(w.amount), fee: Number(w.fee), net_amount: Number(w.net_amount), status: WITHDRAWAL[w.status] } });
}));
router.get('/withdrawals', wrap(async (req, res) => {
  const { page, pageSize } = v.pageParams(req.query);
  const rows = await wallet.listWithdrawals(req.user.id, { page, pageSize });
  res.json({ items: rows.map((w) => ({ ...w, amount: Number(w.amount), fee: Number(w.fee), net_amount: Number(w.net_amount), status_label: WITHDRAWAL[w.status] })) });
}));

router.get('/referrals', wrap(async (req, res) => res.json({ ...(await referrals.stats(req.user.id)), leaderboard: await referrals.leaderboard(10) })));

router.get('/tutorials', wrap(async (req, res) => res.json({ items: (await query('SELECT slug, title, description FROM tutorials ORDER BY position')).rows })));
router.get('/tutorials/:slug', wrap(async (req, res) => {
  const { rows: [t] } = await query('SELECT slug, title, description, video_url, image_urls, instructions FROM tutorials WHERE slug=$1', [req.params.slug]);
  if (!t) throw new AppError('Tutorial not found', 404);
  res.json({ tutorial: t });
}));

router.get('/support/tickets', wrap(async (req, res) => res.json({ items: await support.listTickets(req.user.id) })));
router.post('/support/tickets', rateLimit({ windowMs: 3600 * 1000, limit: 10, message: { error: 'Too many tickets' } }), wrap(async (req, res) => res.json({ ticket: await support.createTicket(req.user.id, req.body?.subject, req.body?.message) })));
router.get('/support/tickets/:id', wrap(async (req, res) => { if (!v.isUuid(req.params.id)) throw new AppError('Not found', 404); res.json({ ticket: await support.getTicket(req.params.id, req.user.id) }); }));
router.post('/support/tickets/:id/messages', wrap(async (req, res) => { if (!v.isUuid(req.params.id)) throw new AppError('Not found', 404); await support.userReply(req.params.id, req.user.id, req.body?.message); res.json({ ok: true }); }));

router.put('/profile/notifications', wrap(async (req, res) => {
  const b = req.body || {};
  const prefs = { status: b.status !== false, referrals: b.referrals !== false, announcements: b.announcements !== false };
  await query('UPDATE users SET notify_prefs=$2 WHERE id=$1', [req.user.id, JSON.stringify(prefs)]);
  res.json({ notify_prefs: prefs });
}));
router.post('/feedback', rateLimit({ windowMs: 3600 * 1000, limit: 5, message: { error: 'Too many requests' } }), wrap(async (req, res) => {
  const msg = v.text(req.body?.message);
  const rating = parseInt(req.body?.rating, 10);
  if (msg.length < 3 || msg.length > 1000) throw new AppError('Feedback must be 3-1000 characters');
  await query('INSERT INTO feedback(user_id, rating, message) VALUES($1,$2,$3)', [req.user.id, rating >= 1 && rating <= 5 ? rating : null, msg]);
  res.json({ ok: true });
}));
router.get('/activity', wrap(async (req, res) => res.json({ items: (await query('SELECT action, meta, created_at FROM user_activity WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30', [req.user.id])).rows })));
router.get('/notifications', wrap(async (req, res) => res.json({ items: (await query('SELECT id, title, body, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20', [req.user.id])).rows })));

router.get('/export/listings.csv', wrap(async (req, res) => {
  const r = await listings.search({ userId: req.user.id, page: 1, pageSize: 5000 });
  const rows = r.items.map((l) => ({ listing_id: l.listing_code, project: l.project_name, category: l.category, type: l.listing_type, status: LISTING[l.status], amount: l.payment_amount ?? '', created: l.created_at.toISOString(), paid_at: l.paid_at ? l.paid_at.toISOString() : '' }));
  res.type('text/csv').attachment('listings.csv').send(toCsv(rows, ['listing_id', 'project', 'category', 'type', 'status', 'amount', 'created', 'paid_at']));
}));
router.get('/export/payments.csv', wrap(async (req, res) => {
  const { rows } = await query('SELECT txn_number, type, direction, amount, status, description, created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5000', [req.user.id]);
  res.type('text/csv').attachment('payment-history.csv').send(toCsv(rows.map((t) => ({ transaction_id: 'TXN-' + t.txn_number, type: TXN[t.type], direction: t.direction, amount: t.amount, status: TXN_STATUS[t.status], description: t.description, date: t.created_at.toISOString() })), ['transaction_id', 'type', 'direction', 'amount', 'status', 'description', 'date']));
}));

module.exports = router;
