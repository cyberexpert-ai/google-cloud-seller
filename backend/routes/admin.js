'use strict';
const router = require('express').Router();
const argon2 = require('argon2');
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');
const authSvc = require('../services/auth');
const listings = require('../services/listings');
const wallet = require('../services/wallet');
const support = require('../services/support');
const { notify } = require('../services/notify');
const config = require('../../config');
const { AppError } = wallet;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cookieOpts = { httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/', maxAge: 8 * 3600 * 1000 };

// ---- admin auth ----
router.post('/login', authLimiter, wrap(async (req, res) => {
  const a = (await db.query('SELECT * FROM admin_users WHERE lower(email)=lower($1) AND active', [req.body.email || ''])).rows[0];
  const ok = a && await argon2.verify(a.password_hash, req.body.password || '').catch(() => false);
  if (!ok) throw new AppError('Invalid credentials', 401);
  const s = await authSvc.createSession({ adminId: a.id }, req, 1);
  res.cookie('finzo_sid', s.token, cookieOpts);
  await db.query(`INSERT INTO admin_audit_logs(admin_id,action,ip) VALUES ($1,'admin_login',$2)`, [a.id, req.ip]);
  res.json({ csrf: s.csrf, admin: { name: a.name, email: a.email } });
}));
router.get('/me', requireAdmin(), (req, res) => res.json({ admin: req.admin, csrf: req.session.csrf_token }));

// ---- stats ----
router.get('/stats', requireAdmin('read'), wrap(async (_req, res) => {
  const q = async (sql) => Number((await db.query(sql)).rows[0].n);
  res.json({
    total_users: await q('SELECT count(*) n FROM users'),
    active_users: await q(`SELECT count(*) n FROM users WHERE status='active'`),
    total_listings: await q('SELECT count(*) n FROM listings'),
    pending_listings: await q(`SELECT count(*) n FROM listings WHERE status='pending'`),
    approved_listings: await q(`SELECT count(*) n FROM listings WHERE status='approved'`),
    rejected_listings: await q(`SELECT count(*) n FROM listings WHERE status='rejected'`),
    paid_listings: await q(`SELECT count(*) n FROM listings WHERE status='paid'`),
    total_earnings: await q(`SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE type='listing_payment'`),
    total_withdrawals: await q(`SELECT COALESCE(SUM(amount),0) n FROM withdrawals WHERE status='paid'`),
    pending_withdrawals: await q(`SELECT count(*) n FROM withdrawals WHERE status IN ('pending','processing','approved')`),
    referral_rewards: await q('SELECT COALESCE(SUM(amount),0) n FROM referral_rewards'),
    open_tickets: await q(`SELECT count(*) n FROM support_tickets WHERE status IN ('open','in_progress','waiting_user')`),
  });
}));
router.get('/reports', requireAdmin('read'), wrap(async (req, res) => {
  const unit = req.query.unit === 'month' ? 'month' : 'day';
  res.json((await db.query(`SELECT date_trunc('${unit}', created_at) period, count(*) listings, COALESCE(SUM(price) FILTER (WHERE status='paid'),0) paid FROM listings GROUP BY 1 ORDER BY 1 DESC LIMIT 31`)).rows);
}));

// ---- users ----
router.get('/users', requireAdmin('read'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE';
  if (req.query.status) { p.push(req.query.status); w += ` AND u.status=$${p.length}`; }
  if (req.query.q) { p.push(`%${req.query.q}%`); w += ` AND (u.email ILIKE $${p.length} OR u.full_name ILIKE $${p.length})`; }
  res.json((await db.query(`SELECT u.id,u.full_name,u.email,u.status,u.created_at, w.available, w.hold FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE ${w} ORDER BY u.created_at DESC LIMIT 200`, p)).rows);
}));
router.post('/users/:id/status', requireAdmin('wallet'), wrap(async (req, res) => {
  if (!['active', 'suspended', 'banned'].includes(req.body.status)) throw new AppError('Bad status');
  await db.query('UPDATE users SET status=$2 WHERE id=$1', [req.params.id, req.body.status]);
  if (req.body.status !== 'active') await db.query('DELETE FROM user_sessions WHERE user_id=$1', [req.params.id]);
  await audit(req, 'user_status', 'user', req.params.id, { status: req.body.status, reason: req.body.reason });
  res.json({ ok: true });
}));
router.get('/users/:id', requireAdmin('read'), wrap(async (req, res) => {
  const u = (await db.query('SELECT id,full_name,email,status,created_at FROM users WHERE id=$1', [req.params.id])).rows[0];
  if (!u) throw new AppError('Not found', 404);
  res.json({ user: u, wallet: await wallet.getWallet(u.id), listings: (await db.query('SELECT id,listing_code,status,price,created_at FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [u.id])).rows, logins: (await db.query(`SELECT action,ip,created_at FROM user_activity_logs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, [u.id])).rows });
}));
router.post('/users/:id/balance', requireAdmin('wallet'), wrap(async (req, res) => {
  const amt = Number(req.body.amount);
  if (!(amt > 0) || !req.body.reason) throw new AppError('Amount and reason required');
  const t = await db.tx((c) => wallet.adminAdjust(c, req.params.id, amt, req.body.direction === 'debit' ? 'debit' : 'credit', req.body.reason, req.admin.id));
  await audit(req, `balance_${req.body.direction}`, 'user', req.params.id, { amount: amt, reason: req.body.reason, txn: t.txn_code });
  res.json({ txn: t.txn_code });
}));

// ---- listings ----
router.get('/listings', requireAdmin('read'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE';
  if (req.query.status) { p.push(req.query.status); w += ` AND l.status=$${p.length}`; }
  if (req.query.q) { p.push(`%${req.query.q}%`); w += ` AND (l.listing_code ILIKE $${p.length} OR u.email ILIKE $${p.length})`; }
  res.json((await db.query(`SELECT l.id,l.listing_code,l.service_name,l.category_code,l.contact_email,l.first_name,l.surname,l.service_created_at,l.status,l.price,l.rejection_reason,l.created_at,u.email,l.bulk_batch_id,
      (SELECT file_path FROM listing_attachments a WHERE a.listing_id=l.id AND is_primary) screenshot,
      (SELECT count(*) FROM listings d WHERE d.fingerprint=l.fingerprint AND d.id<>l.id) duplicates
      FROM listings l JOIN users u ON u.id=l.user_id WHERE ${w} ORDER BY l.created_at DESC LIMIT 200`, p)).rows);
}));
router.post('/listings/:id/status', requireAdmin('listings'), wrap(async (req, res) => {
  const l = await listings.setStatus(req.params.id, req.body.status, { adminId: req.admin.id, reason: req.body.reason, amount: req.body.amount });
  await audit(req, `listing_${req.body.status}`, 'listing', req.params.id, { reason: req.body.reason, amount: req.body.amount });
  res.json({ status: l.status });
}));
router.get('/files/:name', requireAdmin('read'), (req, res) => res.sendFile(require('path').join(config.storageDir, 'screenshots', require('path').basename(req.params.name))));

// ---- finance ----
router.get('/withdrawals', requireAdmin('read'), wrap(async (req, res) => {
  res.json((await db.query(`SELECT w.id,w.withdrawal_code,w.amount,w.fee,w.status,w.rejection_reason,w.payment_reference,w.created_at,u.email,b.id bank_account_id,b.method,b.masked FROM withdrawals w JOIN users u ON u.id=w.user_id JOIN bank_accounts b ON b.id=w.bank_account_id ${req.query.status ? 'WHERE w.status=$1' : ''} ORDER BY w.created_at DESC LIMIT 200`, req.query.status ? [req.query.status] : [])).rows);
}));
router.get('/bank-accounts/:id/reveal', requireAdmin('finance'), wrap(async (req, res) => {
  const d = await wallet.revealAccountForAdmin(req.params.id);
  await audit(req, 'reveal_payout_details', 'bank_account', req.params.id);
  res.json(d);
}));
router.post('/withdrawals/:id/:action', requireAdmin('withdrawals'), wrap(async (req, res) => {
  const map = { processing: 'processing', approve: 'approve', reject: 'reject', paid: 'paid' };
  if (!map[req.params.action]) throw new AppError('Bad action');
  const w = await wallet.processWithdrawal(req.params.id, map[req.params.action], { adminId: req.admin.id, reason: req.body.reason, reference: req.body.reference });
  await audit(req, `withdrawal_${req.params.action}`, 'withdrawal', req.params.id, { reason: req.body.reason, reference: req.body.reference });
  res.json({ status: w.status });
}));
router.get('/transactions', requireAdmin('read'), wrap(async (req, res) => {
  res.json((await db.query(`SELECT t.txn_code,t.type,t.amount,t.status,t.reference,t.created_at,u.email,l.listing_code FROM transactions t JOIN users u ON u.id=t.user_id LEFT JOIN listings l ON l.id=t.listing_id WHERE ($1::text IS NULL OR t.txn_code=$1 OR u.email ILIKE '%'||$1||'%') ORDER BY t.created_at DESC LIMIT 300`, [req.query.q || null])).rows);
}));
router.get('/export/:what', requireAdmin('export'), wrap(async (req, res) => {
  const q = { payments: `SELECT t.txn_code,t.type,t.amount,t.reference,t.created_at,u.email FROM transactions t JOIN users u ON u.id=t.user_id ORDER BY t.created_at`, listings: `SELECT listing_code,category_code,status,price,created_at FROM listings ORDER BY created_at`, withdrawals: `SELECT withdrawal_code,amount,fee,status,payment_reference,created_at FROM withdrawals ORDER BY created_at` }[req.params.what];
  if (!q) throw new AppError('Unknown export');
  const rows = (await db.query(q)).rows;
  const esc = (v) => { const s = v instanceof Date ? v.toISOString() : String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; }; // CSV-injection safe
  const csv = [Object.keys(rows[0] || {}).join(','), ...rows.map((r) => Object.values(r).map((v) => `"${esc(v).replace(/"/g, '""')}"`).join(','))].join('\n');
  await audit(req, 'export', req.params.what);
  res.set('content-type', 'text/csv').set('content-disposition', `attachment; filename=${req.params.what}.csv`).send(csv);
}));

// ---- pricing ----
router.get('/pricing', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM pricing_rules ORDER BY category_name')).rows)));
router.post('/pricing', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body;
  const r = b.id
    ? await db.query(`UPDATE pricing_rules SET category_name=$2,base_price=$3,min_age_days=$4,max_age_days=$5,age_bonus=$6,eligibility_notes=$7,active=$8,promo_price=$9,promo_starts_at=$10,promo_ends_at=$11,active_from=$12,active_until=$13 WHERE id=$1 RETURNING *`, [b.id, b.category_name, b.base_price, b.min_age_days || 0, b.max_age_days || null, b.age_bonus || 0, b.eligibility_notes || null, b.active !== false, b.promo_price || null, b.promo_starts_at || null, b.promo_ends_at || null, b.active_from || null, b.active_until || null])
    : await db.query(`INSERT INTO pricing_rules(category_code,category_name,base_price,min_age_days,max_age_days,age_bonus,eligibility_notes,promo_price,promo_starts_at,promo_ends_at,active_from,active_until) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`, [b.category_code, b.category_name, b.base_price, b.min_age_days || 0, b.max_age_days || null, b.age_bonus || 0, b.eligibility_notes || null, b.promo_price || null, b.promo_starts_at || null, b.promo_ends_at || null, b.active_from || null, b.active_until || null]);
  await audit(req, 'pricing_upsert', 'pricing_rule', r.rows[0].id, b);
  res.json(r.rows[0]);
}));

// ---- settings (super admin only) ----
const SETTING_KEYS = ['min_withdrawal', 'max_withdrawal', 'withdrawal_fee', 'withdrawal_processing_time', 'registration_open', 'maintenance_mode', 'submissions_open', 'max_screenshot_mb', 'membership_required', 'referral_reward', 'referral_enabled', 'referral_min_listings', 'referral_max_rewards_per_user', 'referral_campaign_start', 'referral_campaign_end', 'referral_eligibility_days', 'example_instructions', 'supported_payment_methods', 'max_video_mb', 'session_days', 'site_name', 'bot_welcome_message', 'support_welcome_message'];
router.get('/settings', requireAdmin('read'), wrap(async (_req, res) => res.json(Object.fromEntries((await db.query('SELECT key,value FROM system_settings')).rows.map((r) => [r.key, r.value])))));
router.put('/settings', requireAdmin('*'), wrap(async (req, res) => {
  for (const [k, v] of Object.entries(req.body)) { if (!SETTING_KEYS.includes(k)) throw new AppError(`Unknown setting ${k}`); await db.setSetting(k, v); }
  await audit(req, 'settings_update', 'settings', null, req.body);
  res.json({ ok: true });
}));

// ---- channels ----
router.get('/channels', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM mandatory_channels ORDER BY created_at')).rows)));
router.post('/channels', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body;
  const r = b.id
    ? await db.query('UPDATE mandatory_channels SET title=$2,chat_id=$3,url=$4,enabled=$5 WHERE id=$1 RETURNING *', [b.id, b.title, b.chat_id, b.url, b.enabled !== false])
    : await db.query('INSERT INTO mandatory_channels(title,chat_id,url) VALUES ($1,$2,$3) RETURNING *', [b.title, b.chat_id, b.url]);
  await audit(req, 'channel_upsert', 'channel', r.rows[0].id, b); res.json(r.rows[0]);
}));
router.delete('/channels/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM mandatory_channels WHERE id=$1', [req.params.id]); await audit(req, 'channel_delete', 'channel', req.params.id); res.json({ ok: true }); }));

// ---- content ----
router.get('/content', requireAdmin('read'), wrap(async (_req, res) => res.json({ categories: (await db.query('SELECT * FROM tutorial_categories ORDER BY sort_order')).rows, items: (await db.query('SELECT * FROM tutorials ORDER BY created_at DESC')).rows })));
router.post('/content', requireAdmin('listings'), wrap(async (req, res) => {
  const b = req.body;
  if (!b.title) throw new AppError('Title required');
  if (b.media_url && !/^https?:\/\//.test(b.media_url)) throw new AppError('Media URL must be http(s)');
  const r = b.id
    ? await db.query('UPDATE tutorials SET category_id=$2,title=$3,body=$4,media_url=$5,media_type=$6,kind=$7,published=$8 WHERE id=$1 RETURNING *', [b.id, b.category_id || null, b.title, b.body, b.media_url || null, b.media_type || null, b.kind || 'tutorial', b.published !== false])
    : await db.query('INSERT INTO tutorials(category_id,title,body,media_url,media_type,kind) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [b.category_id || null, b.title, b.body, b.media_url || null, b.media_type || null, b.kind || 'tutorial']);
  await audit(req, 'content_upsert', 'tutorial', r.rows[0].id); res.json(r.rows[0]);
}));
router.delete('/content/:id', requireAdmin('listings'), wrap(async (req, res) => { const old = (await db.query('DELETE FROM tutorials WHERE id=$1 RETURNING media_path,thumbnail_path', [req.params.id])).rows[0]; if (old) { require('../services/media').removeMedia(old.media_path); require('../services/media').removeMedia(old.thumbnail_path); } await audit(req, 'content_delete', 'tutorial', req.params.id); res.json({ ok: true }); }));

// ---- support ----
router.get('/tickets', requireAdmin('support'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE';
  if (req.query.status) { p.push(req.query.status); w += ` AND t.status=$${p.length}`; }
  if (req.query.assigned) { p.push(req.admin.id); w += ` AND t.assigned_to=$${p.length}`; }
  if (req.query.q) { p.push(`%${req.query.q}%`); w += ` AND (t.ticket_code ILIKE $${p.length} OR u.email ILIKE $${p.length} OR t.subject ILIKE $${p.length} OR EXISTS (SELECT 1 FROM listings l WHERE l.id=t.listing_id AND l.listing_code ILIKE $${p.length}))`; }
  res.json((await db.query(`SELECT t.*, u.email, (SELECT count(*) FROM support_messages m WHERE m.ticket_id=t.id AND m.sender='user' AND NOT m.read_by_admin) unread FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE ${w} ORDER BY t.updated_at DESC LIMIT 200`, p)).rows);
}));
router.get('/tickets/:id', requireAdmin('support'), wrap(async (req, res) => {
  const t = (await db.query('SELECT t.*,u.email,u.full_name FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1', [req.params.id])).rows[0];
  if (!t) throw new AppError('Not found', 404);
  t.messages = (await db.query('SELECT * FROM support_messages WHERE ticket_id=$1 ORDER BY created_at', [t.id])).rows;
  await db.query(`UPDATE support_messages SET read_by_admin=true WHERE ticket_id=$1`, [t.id]);
  res.json(t);
}));
router.post('/tickets/:id/reply', requireAdmin('support'), wrap(async (req, res) => { await support.adminReply(req.params.id, req.admin.id, req.body.body, { internal: !!req.body.internal }); await audit(req, req.body.internal ? 'ticket_note' : 'ticket_reply', 'ticket', req.params.id); res.json({ ok: true }); }));
router.post('/tickets/:id/status', requireAdmin('support'), wrap(async (req, res) => { await support.setTicketStatus(req.params.id, req.body.status, req.admin.id); await audit(req, 'ticket_status', 'ticket', req.params.id, { status: req.body.status }); res.json({ ok: true }); }));
router.post('/tickets/:id/assign', requireAdmin('support'), wrap(async (req, res) => { await support.assign(req.params.id, req.body.adminId || req.admin.id, req.admin.id); await audit(req, 'ticket_assign', 'ticket', req.params.id); res.json({ ok: true }); }));
router.post('/tickets/:id/priority', requireAdmin('support'), wrap(async (req, res) => { if (!['low', 'normal', 'high', 'urgent'].includes(req.body.priority)) throw new AppError('Bad priority'); await db.query('UPDATE support_tickets SET priority=$2 WHERE id=$1', [req.params.id, req.body.priority]); res.json({ ok: true }); }));

// ---- broadcast ----
router.post('/broadcast', requireAdmin('*'), wrap(async (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) throw new AppError('Title and body required');
  const b = (await db.query('INSERT INTO broadcasts(title,body,created_by) VALUES ($1,$2,$3) RETURNING id', [title, body, req.admin.id])).rows[0];
  const users = (await db.query(`SELECT id FROM users WHERE status='active'`)).rows;
  let n = 0; for (const u of users) { if (await notify(u.id, 'announcement', title, body, { dedupeKey: `bc:${b.id}` })) n++; }
  await db.query('UPDATE broadcasts SET sent_count=$2 WHERE id=$1', [b.id, n]);
  await audit(req, 'broadcast', 'broadcast', b.id, { title, recipients: n });
  res.json({ queued: n });
}));

// ---- admin users / roles ----
router.get('/admins', requireAdmin('*'), wrap(async (_req, res) => res.json((await db.query('SELECT a.id,a.email,a.name,a.active,r.name role FROM admin_users a JOIN admin_roles r ON r.id=a.role_id')).rows)));
router.post('/admins', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body; if (!b.password || b.password.length < 12) throw new AppError('Admin password min 12 chars');
  const role = (await db.query('SELECT id FROM admin_roles WHERE name=$1', [b.role])).rows[0]; if (!role) throw new AppError('Unknown role');
  const r = await db.query('INSERT INTO admin_users(email,name,password_hash,role_id) VALUES ($1,$2,$3,$4) RETURNING id', [b.email.toLowerCase(), b.name, await authSvc.hash(b.password), role.id]);
  await audit(req, 'admin_create', 'admin', r.rows[0].id, { email: b.email, role: b.role }); res.status(201).json({ id: r.rows[0].id });
}));

// ---- monitoring ----
router.get('/audit-logs', requireAdmin('*'), wrap(async (_req, res) => res.json((await db.query('SELECT l.*, a.email admin_email FROM admin_audit_logs l LEFT JOIN admin_users a ON a.id=l.admin_id ORDER BY l.created_at DESC LIMIT 300')).rows)));
router.get('/health', requireAdmin('read'), wrap(async (_req, res) => {
  const q = async (s) => Number((await db.query(s)).rows[0].n);
  res.json({
    db: 'ok', failed_notifications: await q(`SELECT count(*) n FROM notifications WHERE telegram_error IS NOT NULL AND NOT telegram_sent`),
    failed_jobs: await q(`SELECT count(*) n FROM background_jobs WHERE status='failed'`), queued_jobs: await q(`SELECT count(*) n FROM background_jobs WHERE status='queued'`),
    failed_emails: await q(`SELECT count(*) n FROM email_logs WHERE status='failed'`),
    suspicious_logins: (await db.query(`SELECT user_id, count(*) n FROM user_activity_logs WHERE action='login_failed' AND created_at>now()-interval '1 hour' GROUP BY user_id HAVING count(*)>=5`)).rows,
    backup: 'Managed by your PostgreSQL provider (see README: Backups). No backup status is faked here.',
  });
}));
router.post('/jobs/retry', requireAdmin('*'), wrap(async (req, res) => { const r = await db.query(`UPDATE background_jobs SET status='queued', attempts=0, run_at=now() WHERE status='failed'`); await audit(req, 'jobs_retry', 'jobs', null, { count: r.rowCount }); res.json({ retried: r.rowCount }); }));


// ================= FINZO CLOUD additions =================
const multer = require('multer');
const media = require('../services/media');
const { toCsv } = require('../services/csv');
const mediaUpload = multer({ dest: media.tmpDir(), limits: { fileSize: 300 * 1024 * 1024, files: 2 } }).fields([{ name: 'file', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]);
const KINDS = ['tutorial', 'help', 'example', 'surname_video'];

// Upload / replace content media (example screenshots, tutorials, Surname Tutorial Video + optional thumbnail + explanation).
router.post('/content/upload', requireAdmin('listings'), mediaUpload, wrap(async (req, res) => {
  const files = req.files || {}; const file = (files.file || [])[0]; const thumb = (files.thumbnail || [])[0];
  const cleanup = () => { media.discard(file); media.discard(thumb); };
  try {
    const b = req.body;
    if (!KINDS.includes(b.kind)) throw new AppError('Invalid content kind');
    if (!b.title) throw new AppError('Title required');
    if (b.media_url && !/^https?:\/\//.test(b.media_url)) throw new AppError('External URL must be http(s)');
    let existing = null;
    if (b.id) existing = (await db.query('SELECT * FROM tutorials WHERE id=$1', [b.id])).rows[0];
    else if (b.kind === 'surname_video') existing = (await db.query(`SELECT * FROM tutorials WHERE kind='surname_video' ORDER BY created_at DESC LIMIT 1`)).rows[0];
    const maxVideo = Number(await db.getSetting('max_video_mb', 100)) * 1048576;
    const allowed = b.kind === 'surname_video' ? media.VIDEOS : b.kind === 'example' ? media.IMAGES : [...media.IMAGES, ...media.VIDEOS];
    let saved = null; let savedThumb = null;
    if (file) saved = media.acceptUpload(file, allowed, media.VIDEOS.includes(file.mimetype) ? maxVideo : 10 * 1048576);
    if (thumb) savedThumb = media.acceptUpload(thumb, media.IMAGES, 5 * 1048576);
    if (b.kind === 'surname_video' && !saved && !b.media_url && !(existing && (existing.media_path || existing.media_url))) throw new AppError('Upload a video (MP4/WebM) or provide a video link');
    const mediaPath = saved ? saved.name : (b.media_url ? null : existing && existing.media_path) || null;
    const mediaType = saved ? (media.VIDEOS.includes(saved.mime) ? 'video' : 'image') : (b.media_url ? (b.media_type || 'link') : existing && existing.media_type) || null;
    const thumbPath = savedThumb ? savedThumb.name : (existing && existing.thumbnail_path) || null;
    const vals = [b.category_id || null, b.title, b.body || null, b.media_url || (saved ? null : existing && existing.media_url) || null, mediaPath, thumbPath, mediaType, b.kind, b.published !== 'false' && b.published !== false];
    let row;
    if (existing) {
      row = (await db.query('UPDATE tutorials SET category_id=$2,title=$3,body=$4,media_url=$5,media_path=$6,thumbnail_path=$7,media_type=$8,kind=$9,published=$10 WHERE id=$1 RETURNING *', [existing.id, ...vals])).rows[0];
      if (saved || b.media_url) media.removeMedia(existing.media_path !== mediaPath ? existing.media_path : null);
      if (savedThumb) media.removeMedia(existing.thumbnail_path !== thumbPath ? existing.thumbnail_path : null);
    } else {
      row = (await db.query('INSERT INTO tutorials(category_id,title,body,media_url,media_path,thumbnail_path,media_type,kind,published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *', vals)).rows[0];
    }
    await audit(req, 'content_upload', 'tutorial', row.id, { kind: b.kind, replaced: !!existing });
    res.json({ ...row, media_url_public: row.media_path ? media.urlFor(row.media_path) : row.media_url, thumbnail_url: media.urlFor(row.thumbnail_path) });
  } catch (e) { cleanup(); throw e; }
}));
// Remove only the thumbnail or only the media of a content item without deleting it.
router.post('/content/:id/clear-media', requireAdmin('listings'), wrap(async (req, res) => {
  const t = (await db.query('SELECT * FROM tutorials WHERE id=$1', [req.params.id])).rows[0];
  if (!t) throw new AppError('Not found', 404);
  if (req.body.what === 'thumbnail') { media.removeMedia(t.thumbnail_path); await db.query('UPDATE tutorials SET thumbnail_path=NULL WHERE id=$1', [t.id]); }
  else { media.removeMedia(t.media_path); await db.query('UPDATE tutorials SET media_path=NULL, media_url=NULL, media_type=NULL WHERE id=$1', [t.id]); }
  await audit(req, 'content_clear_media', 'tutorial', t.id, { what: req.body.what });
  res.json({ ok: true });
}));

// FAQs & banners
router.get('/faqs', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM faqs ORDER BY sort_order, created_at')).rows)));
router.post('/faqs', requireAdmin('listings'), wrap(async (req, res) => {
  const b = req.body; if (!b.question || !b.answer) throw new AppError('Question and answer required');
  const r = b.id ? await db.query('UPDATE faqs SET question=$2,answer=$3,sort_order=$4,published=$5 WHERE id=$1 RETURNING *', [b.id, b.question, b.answer, b.sort_order || 0, b.published !== false])
    : await db.query('INSERT INTO faqs(question,answer,sort_order) VALUES ($1,$2,$3) RETURNING *', [b.question, b.answer, b.sort_order || 0]);
  await audit(req, 'faq_upsert', 'faq', r.rows[0].id); res.json(r.rows[0]);
}));
router.delete('/faqs/:id', requireAdmin('listings'), wrap(async (req, res) => { await db.query('DELETE FROM faqs WHERE id=$1', [req.params.id]); await audit(req, 'faq_delete', 'faq', req.params.id); res.json({ ok: true }); }));
router.get('/banners', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT * FROM banners ORDER BY created_at DESC')).rows)));
router.post('/banners', requireAdmin('listings'), wrap(async (req, res) => {
  const b = req.body; if (!b.title) throw new AppError('Title required');
  if (b.link_url && !/^https?:\/\//.test(b.link_url)) throw new AppError('Link must be http(s)');
  const r = b.id ? await db.query('UPDATE banners SET title=$2,body=$3,link_url=$4,active=$5,starts_at=$6,ends_at=$7 WHERE id=$1 RETURNING *', [b.id, b.title, b.body || null, b.link_url || null, b.active !== false, b.starts_at || null, b.ends_at || null])
    : await db.query('INSERT INTO banners(title,body,link_url,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5) RETURNING *', [b.title, b.body || null, b.link_url || null, b.starts_at || null, b.ends_at || null]);
  await audit(req, 'banner_upsert', 'banner', r.rows[0].id); res.json(r.rows[0]);
}));
router.delete('/banners/:id', requireAdmin('listings'), wrap(async (req, res) => { await db.query('DELETE FROM banners WHERE id=$1', [req.params.id]); await audit(req, 'banner_delete', 'banner', req.params.id); res.json({ ok: true }); }));

// Analytics, reconciliation, referrals, timelines
router.get('/analytics', requireAdmin('read'), wrap(async (_req, res) => {
  res.json({
    listings_by_day: (await db.query(`SELECT date_trunc('day',created_at)::date d, count(*) n, count(*) FILTER (WHERE status='paid') paid FROM listings WHERE created_at>now()-interval '30 days' GROUP BY 1 ORDER BY 1`)).rows,
    users_by_day: (await db.query(`SELECT date_trunc('day',created_at)::date d, count(*) n FROM users WHERE created_at>now()-interval '30 days' GROUP BY 1 ORDER BY 1`)).rows,
    by_category: (await db.query(`SELECT category_code, count(*) n, COALESCE(SUM(price) FILTER (WHERE status='paid'),0) paid FROM listings GROUP BY 1 ORDER BY n DESC`)).rows,
    by_status: (await db.query('SELECT status, count(*) n FROM listings GROUP BY 1')).rows,
    withdrawals_by_status: (await db.query('SELECT status, count(*) n, COALESCE(SUM(amount),0) total FROM withdrawals GROUP BY 1')).rows,
    sources: (await db.query('SELECT source, count(*) n FROM listings GROUP BY 1')).rows,
  });
}));
// Financial reconciliation: every wallet must equal what its transaction ledger implies.
router.get('/reconciliation', requireAdmin('finance'), wrap(async (_req, res) => {
  const rows = (await db.query(`
    WITH t AS (SELECT user_id,
      COALESCE(SUM(amount) FILTER (WHERE type IN ('listing_payment','referral_reward','admin_credit')),0) credits,
      COALESCE(SUM(amount) FILTER (WHERE type='admin_debit'),0) debits,
      COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_hold'),0) holds,
      COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_release'),0) rel,
      COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_paid'),0) paid FROM transactions GROUP BY user_id)
    SELECT w.user_id, u.email, w.available, w.hold, w.withdrawn, w.lifetime_earnings,
      COALESCE(t.credits,0)-COALESCE(t.debits,0)-COALESCE(t.holds,0)+COALESCE(t.rel,0) AS expected_available,
      COALESCE(t.holds,0)-COALESCE(t.rel,0)-COALESCE(t.paid,0) AS expected_hold,
      COALESCE(t.paid,0) AS expected_withdrawn, COALESCE(t.credits,0) AS expected_lifetime
    FROM wallets w JOIN users u ON u.id=w.user_id LEFT JOIN t ON t.user_id=w.user_id`)).rows;
  const bad = rows.filter((r) => ['available:expected_available', 'hold:expected_hold', 'withdrawn:expected_withdrawn', 'lifetime_earnings:expected_lifetime'].some((p) => { const [a, b] = p.split(':'); return Math.abs(Number(r[a]) - Number(r[b])) > 0.005; }));
  res.json({ wallets_checked: rows.length, mismatches: bad });
}));
router.get('/wallets', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query(`SELECT u.id user_id,u.email,u.full_name,w.available,w.hold,w.withdrawn,w.lifetime_earnings FROM wallets w JOIN users u ON u.id=w.user_id ORDER BY w.available DESC LIMIT 300`)).rows)));
router.get('/payments', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query(`SELECT t.txn_code,t.type,t.amount,t.reference,t.created_at,u.email,l.listing_code FROM transactions t JOIN users u ON u.id=t.user_id LEFT JOIN listings l ON l.id=t.listing_id WHERE t.type IN ('listing_payment','withdrawal_paid','referral_reward') ORDER BY t.created_at DESC LIMIT 300`)).rows)));
router.get('/referrals', requireAdmin('read'), wrap(async (_req, res) => res.json({
  rows: (await db.query(`SELECT r.created_at,r.qualified,r.qualified_at,a.email referrer,b.email referred,rr.amount reward FROM referrals r JOIN users a ON a.id=r.referrer_id JOIN users b ON b.id=r.referred_id LEFT JOIN referral_rewards rr ON rr.referral_id=r.id ORDER BY r.created_at DESC LIMIT 300`)).rows,
  totals: (await db.query(`SELECT count(*) total, count(*) FILTER (WHERE qualified) qualified, COALESCE((SELECT SUM(amount) FROM referral_rewards),0) rewards FROM referrals`)).rows[0],
  leaderboard: await require('../services/referrals').leaderboard(20),
})));
router.get('/users/:id/timeline', requireAdmin('read'), wrap(async (req, res) => {
  res.json((await db.query(`
    SELECT created_at, 'activity' kind, action || COALESCE(' ' || ip,'') detail FROM user_activity_logs WHERE user_id=$1
    UNION ALL SELECT h.created_at, 'listing', l.listing_code || ' → ' || h.to_status FROM listing_status_history h JOIN listings l ON l.id=h.listing_id WHERE l.user_id=$1
    UNION ALL SELECT created_at, 'transaction', txn_code || ' ' || type || ' ' || amount FROM transactions WHERE user_id=$1
    UNION ALL SELECT created_at, 'ticket', ticket_code || ' ' || subject FROM support_tickets WHERE user_id=$1
    UNION ALL SELECT created_at, 'withdrawal', withdrawal_code || ' ' || status || ' ' || amount FROM withdrawals WHERE user_id=$1
    ORDER BY created_at DESC LIMIT 200`, [req.params.id])).rows);
}));
router.get('/users/:id/notes', requireAdmin('read'), wrap(async (req, res) => res.json((await db.query('SELECT n.note,n.created_at,a.email admin FROM admin_notes n LEFT JOIN admin_users a ON a.id=n.admin_id WHERE n.user_id=$1 ORDER BY n.created_at DESC', [req.params.id])).rows)));
router.post('/users/:id/notes', requireAdmin('support'), wrap(async (req, res) => {
  if (!req.body.note) throw new AppError('Note required');
  await db.query('INSERT INTO admin_notes(admin_id,user_id,note) VALUES ($1,$2,$3)', [req.admin.id, req.params.id, req.body.note]);
  await audit(req, 'admin_note', 'user', req.params.id); res.json({ ok: true });
}));
router.get('/bulk-submissions', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query(`SELECT l.bulk_batch_id, u.email, count(*) listings, count(*) FILTER (WHERE l.status='approved' OR l.status='paid') done, min(l.created_at) created_at FROM listings l JOIN users u ON u.id=l.user_id WHERE l.bulk_batch_id IS NOT NULL GROUP BY 1,2 ORDER BY min(l.created_at) DESC LIMIT 200`)).rows)));

// Notification / email / job monitoring
router.get('/notifications-monitor', requireAdmin('read'), wrap(async (_req, res) => res.json({
  failed: (await db.query(`SELECT n.id,n.type,n.title,n.telegram_error,n.created_at,u.email FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.telegram_error IS NOT NULL AND NOT n.telegram_sent ORDER BY n.created_at DESC LIMIT 100`)).rows,
  recent: (await db.query(`SELECT n.id,n.type,n.title,n.telegram_sent,n.created_at,u.email FROM notifications n JOIN users u ON u.id=n.user_id ORDER BY n.created_at DESC LIMIT 100`)).rows,
})));
router.post('/notifications/:id/retry', requireAdmin('*'), wrap(async (req, res) => {
  await db.query(`INSERT INTO background_jobs(type,payload) VALUES ('deliver_notification',$1)`, [JSON.stringify({ id: req.params.id })]);
  await audit(req, 'notification_retry', 'notification', req.params.id); res.json({ ok: true });
}));
router.get('/email-logs', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT to_email,subject,status,error,created_at FROM email_logs ORDER BY created_at DESC LIMIT 200')).rows)));
router.get('/events', requireAdmin('*'), wrap(async (_req, res) => res.json((await db.query(`
  SELECT created_at, 'audit' source, action detail FROM admin_audit_logs
  UNION ALL SELECT created_at, 'job_' || status, type || COALESCE(': ' || last_error,'') FROM background_jobs WHERE status IN ('failed','running')
  UNION ALL SELECT created_at, 'email_' || status, subject || COALESCE(': ' || error,'') FROM email_logs WHERE status IN ('failed')
  ORDER BY created_at DESC LIMIT 200`)).rows)));
router.get('/duplicates', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query(`SELECT lower(contact_email) email, category_code, count(*) n, array_agg(listing_code) listings FROM listings WHERE contact_email IS NOT NULL GROUP BY 1,2 HAVING count(*)>1 ORDER BY n DESC LIMIT 100`)).rows)));

module.exports = router;
