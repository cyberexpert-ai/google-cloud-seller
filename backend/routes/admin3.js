'use strict';
// Admin API, release 1.2: user management, analytics, providers, auto payout, giveaways, CMS (blog + SEO pages). Mounted before routes/admin.js.
const router = require('express').Router();
const multer = require('multer');
const fs = require('fs');
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const media = require('../services/media');
const wallet = require('../services/wallet');
const providers = require('../services/providers');
const upi = require('../services/upi');
const giveaways = require('../services/giveaways');
const proofs = require('../services/proofs');
const ids = require('../services/ids');
const { decrypt } = require('../services/crypto');
const { notify } = require('../services/notify');
const { toCsv } = require('../services/csv');
const { AppError } = wallet;

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const disk = multer({ storage: multer.diskStorage({ destination: (_r, _f, cb) => cb(null, media.tmpDir()), filename: (_r, f, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}`) }), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
const bool = (v, d = false) => (v === undefined || v === null || v === '' ? d : ['true', '1', 'on', true, 1].includes(v));
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

// ================= users =================
router.put('/users/:id', requireAdmin('wallet'), wrap(async (req, res) => {
  const b = req.body || {}; const sets = []; const p = [req.params.id];
  const add = (col, v) => { p.push(v); sets.push(`${col}=$${p.length}`); };
  if (b.full_name !== undefined) { const v = String(b.full_name).trim(); if (v.length < 2 || v.length > 80) throw new AppError('Name must be 2-80 characters'); add('full_name', v); }
  if (b.email !== undefined) { const v = String(b.email).trim().toLowerCase(); if (!EMAIL.test(v)) throw new AppError('Invalid email'); add('email', v); }
  if (b.phone !== undefined) add('phone', String(b.phone).trim().slice(0, 20) || null);
  if (b.admin_note !== undefined) add('admin_note', String(b.admin_note).slice(0, 1000) || null);
  if (b.email_verified !== undefined) add('email_verified', bool(b.email_verified));
  if (!sets.length) throw new AppError('Nothing to update');
  try { await db.query(`UPDATE users SET ${sets.join(',')}, updated_at=now() WHERE id=$1`, p); } catch (e) { if (e.code === '23505') throw new AppError('That email is already used by another user', 409); throw e; }
  await audit(req, 'user_edit', 'user', req.params.id, { fields: Object.keys(b) });
  res.json({ ok: true });
}));
router.get('/users/:id/profile', requireAdmin('read'), wrap(async (req, res) => {
  const u = (await db.query('SELECT id,full_name,email,phone,email_verified,status,auth_provider,admin_note,(avatar_path IS NOT NULL) has_avatar,created_at FROM users WHERE id=$1', [req.params.id])).rows[0];
  if (!u) throw new AppError('Not found', 404);
  res.json(u);
}));
router.get('/users/:id/avatar', requireAdmin('read'), wrap(async (req, res) => {
  const u = (await db.query('SELECT avatar_path FROM users WHERE id=$1 AND avatar_path IS NOT NULL', [req.params.id])).rows[0];
  if (!u) throw new AppError('No avatar', 404);
  res.sendFile(proofs.fileFor(u.avatar_path));
}));

async function createUserRow(c, { full_name, email, verified, status }) {
  const r = await c.query(`INSERT INTO users(full_name,email,password_hash,email_verified,status,auth_provider) VALUES ($1,$2,NULL,$3,$4,'admin') ON CONFLICT DO NOTHING RETURNING id`, [full_name, email, verified, status]);
  if (r.rowCount) await c.query('INSERT INTO wallets(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [r.rows[0].id]);
  return r.rowCount > 0;
}
// A user created here has no password. The person signs in by registering or using Google with the same email; the accounts are then linked.
router.post('/users', requireAdmin('wallet'), wrap(async (req, res) => {
  const b = req.body || {}; const email = String(b.email || '').trim().toLowerCase(); const name = String(b.full_name || '').trim();
  if (!EMAIL.test(email) || name.length < 2) throw new AppError('Enter a valid name and email');
  const status = ['active', 'suspended'].includes(b.status) ? b.status : 'active';
  const ok = await db.tx((c) => createUserRow(c, { full_name: name, email, verified: bool(b.email_verified), status }));
  if (!ok) throw new AppError('A user with this email already exists', 409);
  await audit(req, 'user_create', 'user', null, { email });
  res.status(201).json({ ok: true });
}));
function csvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out.map((s) => s.trim());
}
// CSV columns: full_name,email,verified(yes/no),status(active/suspended). Max 2000 rows. Returns a per-row report.
router.post('/users/bulk', requireAdmin('wallet'), wrap(async (req, res) => {
  const lines = String(req.body.csv || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const rows = (/email/i.test(lines[0] || '') ? lines.slice(1) : lines);
  if (!rows.length) throw new AppError('The CSV has no rows');
  if (rows.length > 2000) throw new AppError('At most 2000 rows per upload');
  const report = { created: 0, skipped: 0, errors: [] }; const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const [name, emailRaw, ver, st] = csvLine(rows[i]); const email = String(emailRaw || '').toLowerCase();
    if (!EMAIL.test(email) || String(name || '').length < 2) { report.errors.push({ row: i + 1, error: 'Invalid name or email' }); continue; }
    if (seen.has(email)) { report.skipped++; continue; } seen.add(email);
    const ok = await db.tx((c) => createUserRow(c, { full_name: name, email, verified: /^(y|yes|true|1|verified)$/i.test(ver || ''), status: /^suspended$/i.test(st || '') ? 'suspended' : 'active' }));
    if (ok) report.created++; else report.skipped++;
  }
  await audit(req, 'user_bulk_create', 'user', null, { created: report.created, skipped: report.skipped });
  res.json(report);
}));
router.post('/users/bulk-action', requireAdmin('wallet'), wrap(async (req, res) => {
  const idsIn = Array.isArray(req.body.ids) ? req.body.ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500) : [];
  if (!idsIn.length) throw new AppError('Select at least one user');
  const a = req.body.action;
  const map = { verify: 'email_verified=true', unverify: 'email_verified=false', suspend: "status='suspended'", activate: "status='active'" };
  if (!map[a]) throw new AppError('Unknown action');
  const r = await db.query(`UPDATE users SET ${map[a]}, updated_at=now() WHERE id = ANY($1::uuid[])`, [idsIn]);
  if (a === 'suspend') await db.query('DELETE FROM user_sessions WHERE user_id = ANY($1::uuid[])', [idsIn]);
  await audit(req, 'user_bulk_action', 'user', null, { action: a, count: r.rowCount });
  res.json({ updated: r.rowCount });
}));
router.get('/users-list', requireAdmin('read'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE';
  if (req.query.status) { p.push(req.query.status); w += ` AND u.status=$${p.length}`; }
  if (req.query.verified === 'yes' || req.query.verified === 'no') w += ` AND u.email_verified=${req.query.verified === 'yes'}`;
  if (req.query.q) { p.push(`%${req.query.q}%`); w += ` AND (u.email ILIKE $${p.length} OR u.full_name ILIKE $${p.length})`; }
  res.json((await db.query(`SELECT u.id,u.full_name,u.email,u.phone,u.status,u.email_verified,u.auth_provider,u.created_at,COALESCE(w.available,0) available,
    (SELECT count(*) FROM listings l WHERE l.user_id=u.id) listings FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE ${w} ORDER BY u.created_at DESC LIMIT 300`, p)).rows);
}));

// ================= analytics =================
router.get('/analytics-full', requireAdmin('read'), wrap(async (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  const series = async (sql) => (await db.query(sql, [days])).rows.map((r) => ({ day: r.day, v: Number(r.v) }));
  const gen = "generate_series(date_trunc('day', now()) - ($1::int - 1) * interval '1 day', date_trunc('day', now()), interval '1 day') d";
  const one = async (sql, p = []) => Number((await db.query(sql, p)).rows[0].n);
  res.json({
    days,
    signups: await series(`SELECT d::date AS day, (SELECT count(*) FROM users u WHERE date_trunc('day', u.created_at)=d) v FROM ${gen} ORDER BY d`),
    listings: await series(`SELECT d::date AS day, (SELECT count(*) FROM listings l WHERE date_trunc('day', l.created_at)=d) v FROM ${gen} ORDER BY d`),
    approved: await series(`SELECT d::date AS day, (SELECT count(*) FROM listings l WHERE l.status IN ('approved','paid') AND date_trunc('day', l.created_at)=d) v FROM ${gen} ORDER BY d`),
    paid_out: await series(`SELECT d::date AS day, (SELECT COALESCE(SUM(w.amount),0) FROM withdrawals w WHERE w.status='paid' AND date_trunc('day', w.paid_at)=d) v FROM ${gen} ORDER BY d`),
    giftcards: await series(`SELECT d::date AS day, (SELECT COALESCE(SUM(o.total),0) FROM gift_card_orders o WHERE o.status='fulfilled' AND date_trunc('day', o.created_at)=d) v FROM ${gen} ORDER BY d`),
    totals: {
      users: await one('SELECT count(*) n FROM users'), verified: await one('SELECT count(*) n FROM users WHERE email_verified'), telegram_linked: await one('SELECT count(*) n FROM telegram_accounts'),
      listings: await one('SELECT count(*) n FROM listings'), approved: await one(`SELECT count(*) n FROM listings WHERE status IN ('approved','paid')`), rejected: await one(`SELECT count(*) n FROM listings WHERE status='rejected'`),
      earnings: await one(`SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE type='listing_payment'`),
      withdrawn: await one(`SELECT COALESCE(SUM(amount),0) n FROM withdrawals WHERE status='paid'`),
      gst_collected: await one(`SELECT COALESCE((SELECT SUM(gst_amount) FROM withdrawals WHERE status='paid'),0) + COALESCE((SELECT SUM(gst_amount) FROM gift_card_orders WHERE status='fulfilled'),0) n`),
      platform_fees: await one(`SELECT COALESCE(SUM(platform_fee),0) n FROM withdrawals WHERE status='paid'`),
      rbi_fees: await one(`SELECT COALESCE(SUM(rbi_fee),0) n FROM withdrawals WHERE status='paid'`),
      provider_fees: await one(`SELECT COALESCE(SUM(provider_fee),0) n FROM gift_card_orders WHERE status='fulfilled'`),
      giftcard_sales: await one(`SELECT COALESCE(SUM(total),0) n FROM gift_card_orders WHERE status='fulfilled'`),
      pending_withdrawals: await one(`SELECT count(*) n FROM withdrawals WHERE status IN ('pending','processing','approved')`),
      open_tickets: await one(`SELECT count(*) n FROM support_tickets WHERE status IN ('open','in_progress','waiting_user')`),
    },
    approval_rate: await (async () => { const r = (await db.query(`SELECT count(*) FILTER (WHERE status IN ('approved','paid')) a, count(*) FILTER (WHERE status IN ('approved','paid','rejected')) t FROM listings`)).rows[0]; return Number(r.t) ? Math.round((Number(r.a) / Number(r.t)) * 100) : 0; })(),
    top_sellers: (await db.query(`SELECT u.full_name,u.email,count(*) listings,COALESCE(SUM(l.price),0) earned FROM listings l JOIN users u ON u.id=l.user_id WHERE l.status IN ('approved','paid') GROUP BY u.id ORDER BY listings DESC LIMIT 10`)).rows,
    top_categories: (await db.query(`SELECT category_code,count(*) listings FROM listings GROUP BY 1 ORDER BY 2 DESC LIMIT 10`)).rows,
    rejection_reasons: (await db.query(`SELECT COALESCE(rejection_reason,'(none)') reason,count(*) n FROM listings WHERE status='rejected' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`)).rows,
  });
}));

// ================= providers =================
router.get('/providers', requireAdmin('*'), wrap(async (_req, res) => res.json(await Promise.all(providers.KINDS.map((k) => providers.publicConfig(k))))));
router.put('/providers/:kind', requireAdmin('*'), wrap(async (req, res) => {
  if (!providers.KINDS.includes(req.params.kind)) throw new AppError('Unknown provider', 404);
  const b = req.body || {};
  let out;
  try { out = await providers.saveConfig(req.params.kind, { name: b.name, base_url: b.base_url, api_key: b.api_key, config: b.config, enabled: bool(b.enabled) }); } catch (e) { throw new AppError(e.message); }
  await audit(req, 'provider_update', 'provider', null, { kind: req.params.kind, enabled: out.enabled, key_changed: Boolean(b.api_key) });
  res.json(out);
}));
router.post('/providers/upi_verify/test', requireAdmin('*'), wrap(async (req, res) => res.json(await upi.verify(req.body.vpa))));

// ================= automatic payout =================
// Sends the payout request to the provider the admin configured. The provider contract is the admin's; this never marks a withdrawal paid unless the provider confirms.
router.post('/withdrawals/:id/auto-pay', requireAdmin('withdrawals'), wrap(async (req, res) => {
  const c = await providers.getConfig('payout');
  if (!c.enabled) throw new AppError('Automatic payout is not enabled (Admin > Providers)');
  const w = (await db.query(`SELECT w.*, b.method, b.holder_name, b.encrypted_details FROM withdrawals w JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.id=$1`, [req.params.id])).rows[0];
  if (!w) throw new AppError('Withdrawal not found', 404);
  if (['paid', 'rejected'].includes(w.status)) throw new AppError(`Withdrawal already ${w.status}`, 409);
  if (w.payout_provider_ref && !bool(req.body.force)) throw new AppError('A payout attempt was already sent. Check the provider dashboard first, then retry with force.', 409);
  const d = decrypt(w.encrypted_details);
  await db.query('UPDATE withdrawals SET payout_mode=$2, payout_provider_ref=$3 WHERE id=$1', [w.id, 'auto', 'attempt']);
  let j;
  try {
    j = await providers.callJson('payout', 'payout', { reference: w.order_id, amount: Number(w.net_amount), currency: 'INR', method: w.method, name: w.holder_name, ...(w.method === 'upi' ? { vpa: d.upi } : { account_number: d.accountNumber, ifsc: d.ifsc, bank_name: d.bankName }) });
  } catch (e) { await audit(req, 'withdrawal_autopay_failed', 'withdrawal', w.id, { error: String(e.message).slice(0, 200) }); throw new AppError(`Provider error: ${e.message}. The payout may or may not have gone through; verify before retrying.`, 502); }
  const okRaw = providers.mapped(c, j, 'success', 'success'); const ref = providers.mapped(c, j, 'ref', 'reference');
  const ok = okRaw === undefined ? Boolean(ref) : [true, 'true', 1, '1', 'success', 'SUCCESS', 'processed'].includes(okRaw);
  if (!ok) { await db.query('UPDATE withdrawals SET payout_provider_ref=NULL WHERE id=$1', [w.id]); throw new AppError('The provider did not accept the payout'); }
  await db.query('UPDATE withdrawals SET payout_provider_ref=$2 WHERE id=$1', [w.id, String(ref || 'confirmed').slice(0, 80)]);
  const done = await wallet.processWithdrawal(w.id, 'paid', { adminId: req.admin.id, reference: String(ref || w.order_id) });
  await audit(req, 'withdrawal_autopay', 'withdrawal', w.id, { ref });
  res.json({ status: done.status, reference: ref });
}));

// ================= giveaways =================
function parseWinnerFields(v) {
  if (Array.isArray(v)) return v;
  return String(v || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 12).map((l) => {
    const [label, type = 'text', req] = l.split('|').map((s) => s.trim());
    return { key: slugify(label).replace(/-/g, '_') || 'field', label: label.slice(0, 60), type: giveaways.FIELD_TYPES.includes(type) ? type : 'text', required: req !== 'optional' };
  });
}
async function giveawayInput(b, cur = {}) {
  const period = giveaways.PERIODS.includes(b.period) ? b.period : (cur.period || 'custom');
  const criteria = Object.keys(giveaways.CRITERIA).includes(b.criteria) ? b.criteria : (cur.criteria || 'sell_count');
  const win = giveaways.windowFor(period);
  const starts = b.starts_at ? new Date(b.starts_at) : (cur.starts_at || win.starts_at);
  const ends = b.ends_at ? new Date(b.ends_at) : (cur.ends_at || win.ends_at);
  if (Number.isNaN(+starts) || Number.isNaN(+ends) || ends <= starts) throw new AppError('End time must be after start time');
  const title = String(b.title ?? cur.title ?? '').trim(); const prize = String(b.prize_title ?? cur.prize_title ?? '').trim();
  if (title.length < 3 || prize.length < 2) throw new AppError('Title and prize are required');
  const target = Number(b.target ?? cur.target ?? 1); if (!(target > 0)) throw new AppError('Target must be above 0');
  const wc = Math.min(1000, Math.max(1, parseInt(b.winners_count ?? cur.winners_count ?? 1, 10) || 1));
  return { period, criteria, starts, ends, title: title.slice(0, 120), prize: prize.slice(0, 120), target, wc,
    description: String(b.description ?? cur.description ?? '').slice(0, 2000), prize_description: String(b.prize_description ?? cur.prize_description ?? '').slice(0, 2000),
    fields: b.winner_fields !== undefined ? parseWinnerFields(b.winner_fields) : (cur.winner_fields || []), require_photo: bool(b.require_photo, cur.require_photo || false),
    status: ['draft', 'active', 'cancelled'].includes(b.status) ? b.status : (cur.status || 'draft'), sort: parseInt(b.sort_order ?? cur.sort_order ?? 100, 10) || 100 };
}
router.get('/giveaways', requireAdmin('read'), wrap(async (_req, res) => {
  res.json({ criteria: giveaways.CRITERIA, rows: (await db.query(`SELECT g.*, (SELECT count(*) FROM giveaway_winners w WHERE w.giveaway_id=g.id) winners FROM giveaways g ORDER BY g.created_at DESC LIMIT 300`)).rows });
}));
router.get('/giveaway-presets', requireAdmin('read'), wrap(async (_req, res) => res.json(giveaways.presets())));
router.post('/giveaways', requireAdmin('listings'), disk.single('image'), wrap(async (req, res) => {
  let img = null;
  try {
    const i = await giveawayInput(req.body);
    if (req.file) img = media.acceptUpload(req.file, media.IMAGES, 5 * 1024 * 1024).name;
    const r = (await db.query(`INSERT INTO giveaways(code,title,description,period,criteria,target,winners_count,starts_at,ends_at,prize_title,prize_description,image_path,winner_fields,require_photo,status,sort_order)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id,code`, [ids.mixedId(10), i.title, i.description, i.period, i.criteria, i.target, i.wc, i.starts, i.ends, i.prize, i.prize_description, img, JSON.stringify(i.fields), i.require_photo, i.status, i.sort])).rows[0];
    await audit(req, 'giveaway_create', 'giveaway', r.id, { title: i.title });
    res.status(201).json(r);
  } catch (e) { if (req.file) media.discard(req.file); if (img) media.removeMedia(img); throw e; }
}));
router.post('/giveaways/from-preset', requireAdmin('listings'), wrap(async (req, res) => {
  const list = giveaways.presets(); const p = list[Number(req.body.index)];
  if (!p) throw new AppError('Unknown preset');
  const i = await giveawayInput({ ...p, prize_title: req.body.prize_title || p.prize_title, prize_description: req.body.prize_description || '', winner_fields: req.body.winner_fields || 'Full name\nAddress|textarea\nPhone|phone', status: req.body.status || 'draft' });
  const r = (await db.query(`INSERT INTO giveaways(code,title,description,period,criteria,target,winners_count,starts_at,ends_at,prize_title,prize_description,winner_fields,require_photo,status,sort_order)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id,code`, [ids.mixedId(10), i.title, i.description, i.period, i.criteria, i.target, p.winners_count || i.wc, i.starts, i.ends, i.prize, i.prize_description, JSON.stringify(i.fields), i.require_photo, i.status, i.sort])).rows[0];
  await audit(req, 'giveaway_create', 'giveaway', r.id, { preset: req.body.index });
  res.status(201).json(r);
}));
router.put('/giveaways/:id', requireAdmin('listings'), disk.single('image'), wrap(async (req, res) => {
  const cur = (await db.query('SELECT * FROM giveaways WHERE id=$1', [req.params.id])).rows[0];
  if (!cur) { if (req.file) media.discard(req.file); throw new AppError('Not found', 404); }
  if (cur.status === 'ended') { if (req.file) media.discard(req.file); throw new AppError('A finalised giveaway cannot be edited', 409); }
  let img = null;
  try {
    const i = await giveawayInput(req.body, cur);
    if (req.file) img = media.acceptUpload(req.file, media.IMAGES, 5 * 1024 * 1024).name;
    await db.query(`UPDATE giveaways SET title=$2,description=$3,period=$4,criteria=$5,target=$6,winners_count=$7,starts_at=$8,ends_at=$9,prize_title=$10,prize_description=$11,image_path=COALESCE($12,image_path),winner_fields=$13,require_photo=$14,status=$15,sort_order=$16,updated_at=now() WHERE id=$1`,
      [cur.id, i.title, i.description, i.period, i.criteria, i.target, i.wc, i.starts, i.ends, i.prize, i.prize_description, img, JSON.stringify(i.fields), i.require_photo, i.status, i.sort]);
    if (img && cur.image_path) media.removeMedia(cur.image_path);
    await audit(req, 'giveaway_update', 'giveaway', cur.id, { title: i.title, status: i.status });
    res.json({ ok: true });
  } catch (e) { if (req.file) media.discard(req.file); if (img) media.removeMedia(img); throw e; }
}));
router.delete('/giveaways/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const n = Number((await db.query('SELECT count(*) n FROM giveaway_winners WHERE giveaway_id=$1', [req.params.id])).rows[0].n);
  if (n) throw new AppError('This giveaway has winners. Cancel it instead of deleting.', 409);
  const g = (await db.query('DELETE FROM giveaways WHERE id=$1 RETURNING image_path', [req.params.id])).rows[0];
  if (g && g.image_path) media.removeMedia(g.image_path);
  await audit(req, 'giveaway_delete', 'giveaway', req.params.id, {});
  res.json({ ok: true });
}));
router.get('/giveaways/:id/standings', requireAdmin('read'), wrap(async (req, res) => {
  const g = (await db.query('SELECT * FROM giveaways WHERE id=$1', [req.params.id])).rows[0];
  if (!g) throw new AppError('Not found', 404);
  const s = await giveaways.scores(g, { limit: 100 });
  const names = (await db.query('SELECT id,full_name,email FROM users WHERE id = ANY($1::uuid[])', [s.rows.map((r) => r.user_id)])).rows;
  res.json(s.rows.map((r) => ({ ...r, full_name: (names.find((n) => n.id === r.user_id) || {}).full_name, email: (names.find((n) => n.id === r.user_id) || {}).email, qualifies: g.criteria === 'leaderboard' ? r.score > 0 : r.score >= Number(g.target) })));
}));
router.post('/giveaways/:id/finalize', requireAdmin('listings'), wrap(async (req, res) => {
  const r = await giveaways.finalize(req.params.id, { adminId: req.admin.id });
  await audit(req, 'giveaway_finalize', 'giveaway', req.params.id, r);
  res.json(r);
}));
router.post('/giveaways/:id/winners', requireAdmin('listings'), wrap(async (req, res) => {
  const r = await giveaways.addWinnerManually(req.params.id, req.body.email);
  await audit(req, 'giveaway_add_winner', 'giveaway', req.params.id, { email: req.body.email });
  res.status(201).json({ code: r.code });
}));
router.get('/giveaway-winners', requireAdmin('read'), wrap(async (req, res) => {
  const p = []; let w = 'TRUE';
  if (req.query.giveaway) { p.push(req.query.giveaway); w += ` AND w.giveaway_id=$${p.length}`; }
  if (req.query.status) { p.push(req.query.status); w += ` AND w.status=$${p.length}`; }
  res.json((await db.query(`SELECT w.id,w.code,w.position,w.score,w.status,w.details,(w.photo_path IS NOT NULL) has_photo,w.reject_reason,w.admin_note,w.show_public,w.created_at,u.full_name,u.email,g.title,g.prize_title,g.period
    FROM giveaway_winners w JOIN users u ON u.id=w.user_id JOIN giveaways g ON g.id=w.giveaway_id WHERE ${w} ORDER BY w.created_at DESC LIMIT 500`, p)).rows);
}));
router.put('/giveaway-winners/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const b = req.body || {}; const w = (await db.query('SELECT w.*, g.title FROM giveaway_winners w JOIN giveaways g ON g.id=w.giveaway_id WHERE w.id=$1', [req.params.id])).rows[0];
  if (!w) throw new AppError('Not found', 404);
  const status = b.status && ['awaiting_details', 'details_submitted', 'accepted', 'rejected', 'shipped', 'received'].includes(b.status) ? b.status : w.status;
  if (status === 'rejected' && !String(b.reject_reason || '').trim()) throw new AppError('Give a reason when rejecting');
  await db.query('UPDATE giveaway_winners SET status=$2, reject_reason=$3, admin_note=COALESCE($4,admin_note), show_public=COALESCE($5,show_public), updated_at=now() WHERE id=$1',
    [w.id, status, status === 'rejected' ? String(b.reject_reason).slice(0, 300) : null, b.admin_note === undefined ? null : String(b.admin_note).slice(0, 1000), b.show_public === undefined ? null : bool(b.show_public)]);
  if (status !== w.status && ['accepted', 'rejected', 'shipped'].includes(status)) {
    const msg = { accepted: 'Your prize details were accepted.', shipped: 'Your prize has been sent. Please confirm when you receive it.', rejected: `Please update your prize details. Reason: ${String(b.reject_reason || '').slice(0, 200)}` }[status];
    await notify(w.user_id, 'giveaway_update', `Prize update: ${w.title}`, msg, { dedupeKey: `gw-${status}:${w.id}:${Date.now()}` }).catch(() => {});
  }
  await audit(req, 'giveaway_winner_update', 'giveaway_winner', w.id, { status });
  res.json({ ok: true });
}));
router.get('/giveaway-winners/:id/photo', requireAdmin('read'), wrap(async (req, res) => {
  const w = (await db.query('SELECT photo_path FROM giveaway_winners WHERE id=$1 AND photo_path IS NOT NULL', [req.params.id])).rows[0];
  if (!w) throw new AppError('No photo', 404);
  res.sendFile(proofs.fileFor(w.photo_path));
}));
router.get('/export-giveaway-winners', requireAdmin('read'), wrap(async (_req, res) => {
  const rows = (await db.query(`SELECT g.title,g.period,w.position,u.full_name,u.email,w.status,w.details::text details FROM giveaway_winners w JOIN users u ON u.id=w.user_id JOIN giveaways g ON g.id=w.giveaway_id ORDER BY g.created_at DESC,w.position`)).rows;
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="giveaway-winners.csv"' }).send(toCsv(rows));
}));

// ================= CMS: blog + SEO pages =================
router.get('/cms', requireAdmin('read'), wrap(async (req, res) => {
  const k = req.query.kind === 'seo' ? 'seo' : 'blog';
  res.json((await db.query('SELECT id,kind,slug,title,excerpt,body,meta_title,meta_description,keywords,status,template_id,fields,(cover_path IS NOT NULL) has_cover,published_at,updated_at FROM cms_pages WHERE kind=$1 ORDER BY updated_at DESC LIMIT 500', [k])).rows);
}));
router.post('/cms', requireAdmin('listings'), disk.single('cover'), wrap(async (req, res) => {
  const b = req.body || {}; let cover = null;
  try {
    const kind = b.kind === 'seo' ? 'seo' : 'blog'; const title = String(b.title || '').trim(); const slug = slugify(b.slug || title);
    if (title.length < 3 || !slug) throw new AppError('Title is required');
    if (req.file) cover = media.acceptUpload(req.file, media.IMAGES, 5 * 1024 * 1024).name;
    const status = b.status === 'published' ? 'published' : 'draft';
    const id = b.id && /^[0-9a-f-]{36}$/i.test(b.id) ? b.id : null;
    let fields = null; try { fields = b.fields ? (typeof b.fields === 'string' ? JSON.parse(b.fields) : b.fields) : null; } catch { throw new AppError('Invalid template fields'); }
    if (fields) fields = { points: String(fields.points || '').slice(0, 8000), faq: String(fields.faq || '').slice(0, 12000), cta_text: String(fields.cta_text || '').slice(0, 60), cta_url: String(fields.cta_url || '').slice(0, 300) };
    const tplId = kind === 'seo' && b.template_id && /^[a-z0-9-]{2,40}$/.test(b.template_id) ? b.template_id : null;
    const vals = [kind, slug, title.slice(0, 160), String(b.excerpt || '').slice(0, 400), String(b.body || '').slice(0, 200000), String(b.meta_title || '').slice(0, 70), String(b.meta_description || '').slice(0, 170), String(b.keywords || '').slice(0, 250), status];
    let row;
    try {
      if (id) row = (await db.query(`UPDATE cms_pages SET kind=$2,slug=$3,title=$4,excerpt=$5,body=$6,meta_title=$7,meta_description=$8,keywords=$9,status=$10,cover_path=COALESCE($11,cover_path),template_id=$12,fields=$13,published_at=CASE WHEN $10='published' THEN COALESCE(published_at,now()) ELSE published_at END,updated_at=now() WHERE id=$1 RETURNING id`, [id, ...vals, cover, tplId, fields ? JSON.stringify(fields) : null])).rows[0];
      else row = (await db.query(`INSERT INTO cms_pages(kind,slug,title,excerpt,body,meta_title,meta_description,keywords,status,cover_path,template_id,fields,published_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CASE WHEN $9='published' THEN now() END) RETURNING id`, [...vals, cover, tplId, fields ? JSON.stringify(fields) : null])).rows[0];
    } catch (e) { if (e.code === '23505') throw new AppError('That slug is already used', 409); throw e; }
    if (!row) throw new AppError('Not found', 404);
    await audit(req, 'cms_save', 'cms', row.id, { kind, slug, status });
    res.status(id ? 200 : 201).json({ id: row.id });
  } catch (e) { if (req.file) media.discard(req.file); if (cover) media.removeMedia(cover); throw e; }
}));
router.delete('/cms/:id', requireAdmin('listings'), wrap(async (req, res) => {
  const r = (await db.query('DELETE FROM cms_pages WHERE id=$1 RETURNING cover_path', [req.params.id])).rows[0];
  if (r && r.cover_path) media.removeMedia(r.cover_path);
  await audit(req, 'cms_delete', 'cms', req.params.id, {});
  res.json({ ok: true });
}));


// ---- SEO templates (release 1.6) ----
const seoTpl = require('../services/seoTemplates');
router.get('/seo-templates', requireAdmin('read'), wrap(async (_req, res) => res.json({ templates: await seoTpl.list(), placeholders: seoTpl.PLACEHOLDERS })));
router.post('/seo-templates', requireAdmin('*'), wrap(async (req, res) => { let id; try { id = await seoTpl.save(req.body || {}); } catch (e) { throw new AppError(e.message); } await audit(req, 'seo_template_save', 'seo_template', id, {}); res.json({ id }); }));
router.delete('/seo-templates/:id', requireAdmin('*'), wrap(async (req, res) => { await seoTpl.remove(String(req.params.id).slice(0, 40)); await audit(req, 'seo_template_delete', 'seo_template', req.params.id, {}); res.json({ ok: true }); }));
router.post('/seo-templates/preview', requireAdmin('read'), wrap(async (req, res) => {
  const b = req.body || {}; const name = (await require('../services/brand').get()).name;
  const tpl = b.html ? String(b.html) : ((await seoTpl.get(b.template_id)) || {}).html || '';
  res.json({ html: seoTpl.render(tpl, { title: b.title || 'Page title', excerpt: b.excerpt || '', body: b.body || '', fields: b.fields || {} }, name) });
}));

module.exports = router;
