'use strict';
const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const db = require('../db');
const config = require('../../config');
const { requireUser } = require('../middleware/auth');
const listings = require('../services/listings');
const wallet = require('../services/wallet');
const referrals = require('../services/referrals');
const support = require('../services/support');
const bulk = require('../services/bulk');
const { AppError } = wallet;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireUser);

// ---- dashboard ----
router.get('/dashboard', wrap(async (req, res) => {
  const id = req.user.id;
  const s = (await db.query(`SELECT count(*) total, count(*) FILTER (WHERE status='pending') pending, count(*) FILTER (WHERE status='approved') approved, count(*) FILTER (WHERE status='rejected') rejected FROM listings WHERE user_id=$1`, [id])).rows[0];
  const w = await wallet.getWallet(id);
  const refs = await referrals.stats(id);
  const notifs = (await db.query('SELECT id,type,title,body,read,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5', [id])).rows;
  const activity = (await db.query(`SELECT l.listing_code, h.to_status, h.created_at FROM listing_status_history h JOIN listings l ON l.id=h.listing_id WHERE l.user_id=$1 ORDER BY h.created_at DESC LIMIT 8`, [id])).rows;
  res.json({ listings: { total: +s.total, pending: +s.pending, approved: +s.approved, rejected: +s.rejected }, wallet: w, referrals: refs, notifications: notifs, activity });
}));

// ---- categories / pricing quote / examples ----
router.get('/categories', wrap(async (_req, res) => {
  res.json((await db.query('SELECT category_code, category_name, base_price, min_age_days, max_age_days, eligibility_notes FROM pricing_rules WHERE active ORDER BY category_name')).rows);
}));
router.get('/quote', wrap(async (req, res) => res.json(await listings.quote(req.query.category, req.query.date))));
router.get('/examples', wrap(async (_req, res) => {
  res.json({ instructions: await db.getSetting('example_instructions', ''), examples: (await db.query(`SELECT id,title,body,COALESCE('/media/'||media_path, media_url) media_url FROM tutorials WHERE kind='example' AND published ORDER BY created_at`)).rows });
}));

// ---- listings ----
router.post('/listings', upload.single('screenshot'), wrap(async (req, res) => {
  if (!req.file) throw new AppError('One screenshot is required');
  const b = req.body;
  const l = await listings.createListing(req.user.id, { categoryCode: b.category, email: b.email, firstName: b.firstName, surname: b.surname, serviceName: b.serviceName, description: b.description, serviceDate: b.serviceDate || null, screenshot: { buffer: req.file.buffer, mime: req.file.mimetype }, source: 'web' });
  res.status(201).json({ id: l.id, listing_code: l.listing_code, price: Number(l.price), status: l.status });
}));
router.get('/listings', wrap(async (req, res) => res.json(await listings.listForUser(req.user.id, req.query))));
router.get('/listings/:id', wrap(async (req, res) => {
  const l = await listings.getForUser(req.user.id, req.params.id);
  if (!l) throw new AppError('Not found', 404);
  res.json(l);
}));
router.get('/files/:name', wrap(async (req, res) => { // owner-only screenshot access
  const rel = `screenshots/${path.basename(req.params.name)}`;
  const ok = (await db.query(`SELECT 1 FROM listing_attachments a JOIN listings l ON l.id=a.listing_id WHERE a.file_path=$1 AND l.user_id=$2`, [rel, req.user.id])).rowCount;
  if (!ok) throw new AppError('Not found', 404);
  res.sendFile(path.join(config.storageDir, rel));
}));

// Bulk: preview validates everything; submit creates valid rows only.
async function parseBulkInput(req) {
  const text = req.file ? req.file.buffer.toString('utf8') : (req.body.text || '');
  const rows = bulk.parseRows(text);
  if (!rows.length) throw new AppError('No rows found');
  if (rows.length > 200) throw new AppError('Maximum 200 rows per submission');
  const existing = new Set((await db.query(`SELECT fingerprint FROM listings WHERE status<>'rejected'`)).rows.map((r) => r.fingerprint));
  return bulk.validateRows(rows, await listings.activeRules(), existing);
}
router.post('/bulk/preview', upload.single('file'), wrap(async (req, res) => res.json(await parseBulkInput(req))));
router.post('/bulk/submit', upload.single('file'), wrap(async (req, res) => {
  const v = await parseBulkInput(req);
  const batchId = require('crypto').randomUUID();
  const r = await listings.bulkCreate(req.user.id, v.valid, batchId);
  res.status(201).json({ summary: v.summary, created: r.created.map((l) => l.listing_code), failed: r.failed, invalid: v.invalid });
}));

// ---- wallet ----
router.get('/wallet', wrap(async (req, res) => res.json(await wallet.getWallet(req.user.id))));
router.get('/transactions', wrap(async (req, res) => {
  res.json((await db.query(`SELECT t.txn_code,t.type,t.amount,t.status,t.reference,t.created_at,l.listing_code FROM transactions t LEFT JOIN listings l ON l.id=t.listing_id WHERE t.user_id=$1 ORDER BY t.created_at DESC LIMIT 200`, [req.user.id])).rows);
}));
router.get('/payout-accounts', wrap(async (req, res) => res.json((await db.query('SELECT id,method,holder_name,masked FROM bank_accounts WHERE user_id=$1', [req.user.id])).rows)));
router.post('/payout-accounts', wrap(async (req, res) => res.status(201).json(await wallet.saveBankAccount(req.user.id, req.body))));
router.delete('/payout-accounts/:id', wrap(async (req, res) => {
  try { await db.query('DELETE FROM bank_accounts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); } catch (e) { if (e.code === '23503') throw new AppError('Account used by a withdrawal and cannot be deleted', 409); throw e; }
  res.json({ ok: true });
}));
router.get('/withdrawals', wrap(async (req, res) => res.json((await db.query(`SELECT w.withdrawal_code,w.amount,w.fee,w.status,w.rejection_reason,w.payment_reference,w.created_at,w.paid_at,b.masked FROM withdrawals w JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.user_id=$1 ORDER BY w.created_at DESC`, [req.user.id])).rows)));
router.post('/withdrawals', wrap(async (req, res) => {
  const w = await wallet.requestWithdrawal(req.user.id, req.body.bankAccountId, req.body.amount, req.headers['idempotency-key'] || req.body.idempotencyKey);
  res.status(201).json({ withdrawal_code: w.withdrawal_code, status: w.status });
}));
router.get('/withdrawal-settings', wrap(async (_req, res) => res.json({ min: await db.getSetting('min_withdrawal'), max: await db.getSetting('max_withdrawal'), fee: await db.getSetting('withdrawal_fee'), processing_time: await db.getSetting('withdrawal_processing_time') })));

// ---- referrals ----
router.get('/referrals', wrap(async (req, res) => res.json({ ...(await referrals.stats(req.user.id)), link: `https://t.me/${config.bots.sellerUsername}?start=ref_${(await referrals.ensureCode(req.user.id))}` })));
router.get('/leaderboard', wrap(async (_req, res) => res.json(await referrals.leaderboard())));

// ---- support ----
router.get('/tickets', wrap(async (req, res) => res.json(await support.listTickets(req.user.id, req.query))));
router.post('/tickets', wrap(async (req, res) => res.status(201).json(await support.createTicket(req.user.id, { ...req.body, source: 'web' }))));
router.get('/tickets/:id', wrap(async (req, res) => { const t = await support.getTicket(req.user.id, req.params.id); if (!t) throw new AppError('Not found', 404); res.json(t); }));
router.post('/tickets/:id/reply', wrap(async (req, res) => { await support.userReply(req.user.id, req.params.id, req.body.body, 'web'); res.json({ ok: true }); }));
router.get('/support-context', wrap(async (req, res) => res.json(await support.context(req.user.id))));

// ---- notifications / prefs / content ----
router.get('/notifications', wrap(async (req, res) => res.json((await db.query('SELECT id,type,title,body,read,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [req.user.id])).rows)));
router.post('/notifications/read', wrap(async (req, res) => { await db.query('UPDATE notifications SET read=true WHERE user_id=$1', [req.user.id]); res.json({ ok: true }); }));
router.get('/notification-preferences', wrap(async (req, res) => res.json((await db.query('SELECT website,telegram,email FROM notification_preferences WHERE user_id=$1', [req.user.id])).rows[0])));
router.put('/notification-preferences', wrap(async (req, res) => {
  const { website, telegram, email } = req.body;
  await db.query('UPDATE notification_preferences SET website=$2, telegram=$3, email=$4 WHERE user_id=$1', [req.user.id, !!website, !!telegram, !!email]);
  res.json({ ok: true });
}));
router.get('/tutorials', wrap(async (req, res) => res.json((await db.query(`SELECT t.id,t.title,t.body,COALESCE('/media/'||t.media_path, t.media_url) media_url,CASE WHEN t.thumbnail_path IS NULL THEN NULL ELSE '/media/'||t.thumbnail_path END thumbnail_url,t.media_type,t.kind,c.name category,(p.user_id IS NOT NULL) completed FROM tutorials t LEFT JOIN tutorial_categories c ON c.id=t.category_id LEFT JOIN tutorial_progress p ON p.tutorial_id=t.id AND p.user_id=$2 WHERE t.published AND t.kind=$1 ORDER BY c.sort_order, t.created_at`, [req.query.kind === 'help' ? 'help' : 'tutorial', req.user.id])).rows)));
router.get('/announcements', wrap(async (_req, res) => res.json((await db.query('SELECT title,body,created_at FROM broadcasts ORDER BY created_at DESC LIMIT 20')).rows)));

router.put('/profile', wrap(async (req, res) => {
  if (!req.body.fullName || req.body.fullName.length < 2) throw new AppError('Name required');
  await db.query('UPDATE users SET full_name=$2, updated_at=now() WHERE id=$1', [req.user.id, req.body.fullName.trim()]);
  res.json({ ok: true });
}));


// ================= FINZO CLOUD additions =================
const { toCsv } = require('../services/csv');
const media = require('../services/media');
const sendCsv = (res, name, rows) => res.set('content-type', 'text/csv; charset=utf-8').set('content-disposition', `attachment; filename=${name}`).send(toCsv(rows));

// Surname tutorial video (managed by admin, never hardcoded)
router.get('/surname-video', wrap(async (_req, res) => {
  const t = (await db.query(`SELECT id,title,body,media_url,media_path,thumbnail_path,media_type FROM tutorials WHERE kind='surname_video' AND published ORDER BY created_at DESC LIMIT 1`)).rows[0];
  if (!t || (!t.media_path && !t.media_url)) return res.json(null);
  res.json({ id: t.id, title: t.title, explanation: t.body, type: t.media_path ? 'video' : (t.media_type || 'link'), video_url: t.media_path ? media.urlFor(t.media_path) : t.media_url, thumbnail_url: media.urlFor(t.thumbnail_path) });
}));

// Bulk template + error report
router.get('/bulk/template', (_req, res) => res.set('content-type', 'text/csv').set('content-disposition', 'attachment; filename=finzo-cloud-bulk-template.csv').send(bulk.TEMPLATE));
router.post('/bulk/error-report', upload.single('file'), wrap(async (req, res) => {
  const v = await parseBulkInput(req);
  res.set('content-type', 'text/csv').set('content-disposition', 'attachment; filename=bulk-errors.csv').send(bulk.errorReportCsv(v.invalid));
}));

// Exports and receipts
router.get('/listings-export', wrap(async (req, res) => sendCsv(res, 'my-listings.csv', (await db.query(`SELECT listing_code,service_name,category_code,contact_email AS email,first_name,surname,status,price,rejection_reason,created_at,paid_at FROM listings WHERE user_id=$1 ORDER BY created_at DESC`, [req.user.id])).rows)));
router.get('/wallet-statement', wrap(async (req, res) => sendCsv(res, 'wallet-statement.csv', (await db.query(`SELECT t.txn_code,t.type,t.amount,t.status,t.reference,l.listing_code,t.created_at FROM transactions t LEFT JOIN listings l ON l.id=t.listing_id WHERE t.user_id=$1 ORDER BY t.created_at`, [req.user.id])).rows)));
router.get('/receipts/:code', wrap(async (req, res) => {
  const t = (await db.query(`SELECT t.*, l.listing_code, u.full_name, u.email FROM transactions t JOIN users u ON u.id=t.user_id LEFT JOIN listings l ON l.id=t.listing_id WHERE t.txn_code=$1 AND t.user_id=$2`, [req.params.code, req.user.id])).rows[0];
  if (!t) throw new AppError('Receipt not found', 404);
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Receipt ${e(t.txn_code)}</title><body style="font-family:system-ui;max-width:520px;margin:30px auto"><h2>FINZO CLOUD Receipt</h2><table style="width:100%;border-collapse:collapse">${[['Transaction ID', t.txn_code], ['Type', t.type], ['Amount', t.amount], ['Status', t.status], ['Listing', t.listing_code || '-'], ['Reference', t.reference || '-'], ['Date', new Date(t.created_at).toISOString()], ['Account', `${t.full_name} (${t.email})`]].map(([k, v]) => `<tr><td style="padding:6px;border-bottom:1px solid #ddd"><b>${e(k)}</b></td><td style="padding:6px;border-bottom:1px solid #ddd">${e(v)}</td></tr>`).join('')}</table><p><button onclick="window.print()">Print / Save as PDF</button></p></body>`);
}));

// Sessions, devices, security activity
router.get('/sessions', wrap(async (req, res) => res.json((await db.query(`SELECT id,ip,user_agent,created_at,expires_at,(id=$2) AS current FROM user_sessions WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC`, [req.user.id, req.session.id])).rows)));
router.delete('/sessions/:id', wrap(async (req, res) => { await db.query('DELETE FROM user_sessions WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]); res.json({ ok: true }); }));
router.get('/security-activity', wrap(async (req, res) => res.json((await db.query(`SELECT action,ip,created_at FROM user_activity_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30`, [req.user.id])).rows)));

// Global search (own records only)
router.get('/search', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ listings: [], tickets: [], transactions: [] });
  const like = `%${q}%`; const id = req.user.id;
  res.json({
    listings: (await db.query(`SELECT id,listing_code,service_name,status FROM listings WHERE user_id=$1 AND (listing_code ILIKE $2 OR service_name ILIKE $2 OR contact_email ILIKE $2) ORDER BY created_at DESC LIMIT 5`, [id, like])).rows,
    tickets: (await db.query(`SELECT ticket_code,subject,status FROM support_tickets WHERE user_id=$1 AND (ticket_code ILIKE $2 OR subject ILIKE $2) ORDER BY created_at DESC LIMIT 5`, [id, like])).rows,
    transactions: (await db.query(`SELECT txn_code,type,amount FROM transactions WHERE user_id=$1 AND txn_code ILIKE $2 ORDER BY created_at DESC LIMIT 5`, [id, like])).rows,
  });
}));

// Content: FAQs, banners, tutorial progress, profile completion, referral history
router.get('/faqs', wrap(async (_req, res) => res.json((await db.query('SELECT question,answer FROM faqs WHERE published ORDER BY sort_order, created_at')).rows)));
router.get('/banners', wrap(async (_req, res) => res.json((await db.query(`SELECT id,title,body,link_url FROM banners WHERE active AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>=now()) ORDER BY created_at DESC LIMIT 5`)).rows)));
router.post('/tutorials/:id/progress', wrap(async (req, res) => {
  await db.query(`INSERT INTO tutorial_progress(user_id,tutorial_id) SELECT $1,id FROM tutorials WHERE id=$2 ON CONFLICT DO NOTHING`, [req.user.id, req.params.id]);
  res.json({ ok: true });
}));
router.get('/profile-completion', wrap(async (req, res) => {
  const id = req.user.id;
  const checks = {
    'Name added': true,
    'Email verified': !!req.user.email_verified,
    'Telegram linked': (await db.query('SELECT 1 FROM telegram_accounts WHERE user_id=$1', [id])).rowCount > 0,
    'Payout account added': (await db.query('SELECT 1 FROM bank_accounts WHERE user_id=$1', [id])).rowCount > 0,
    'First listing submitted': (await db.query('SELECT 1 FROM listings WHERE user_id=$1', [id])).rowCount > 0,
  };
  const done = Object.values(checks).filter(Boolean).length;
  res.json({ percent: Math.round((done / Object.keys(checks).length) * 100), checks });
}));
router.get('/referral-history', wrap(async (req, res) => res.json((await db.query(`SELECT split_part(u.full_name,' ',1) AS name, r.qualified, r.created_at, r.qualified_at, rr.amount AS reward FROM referrals r JOIN users u ON u.id=r.referred_id LEFT JOIN referral_rewards rr ON rr.referral_id=r.id WHERE r.referrer_id=$1 ORDER BY r.created_at DESC`, [req.user.id])).rows)));

module.exports = router;
