'use strict';
// Seller tools, release 2.1: preferences, goals, notes, favourite brands, feedback, monthly summary, achievements, site notice.
const router = require('express').Router();
const db = require('../db');
const { requireUser } = require('../middleware/auth');
const { AppError } = require('../services/wallet');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const PREF_KEYS = { accent: ['green', 'blue', 'violet', 'orange', 'rose'], density: ['comfortable', 'compact'], font: ['normal', 'large', 'xlarge'], motion: ['on', 'off'], widgets: null, sound: ['on', 'off'], confirm: ['on', 'off'], start: null, currency_hide: ['on', 'off'] };
const START = new Set(['dashboard', 'sell', 'listings', 'wallet', 'tools']);
const WIDGETS = ['balance', 'actions', 'goals', 'tip', 'recent', 'achievements'];

router.get('/notice', wrap(async (_req, res) => {
  const n = await db.getSetting('site_notice', null);
  res.set('Cache-Control', 'public, max-age=30').json(n && n.enabled && n.text ? { text: String(n.text).slice(0, 300), level: ['info', 'warn', 'ok'].includes(n.level) ? n.level : 'info' } : null);
}));

// ---- preferences (13 options) ----
router.get('/prefs', requireUser, wrap(async (req, res) => {
  const r = (await db.query('SELECT prefs FROM user_prefs WHERE user_id=$1', [req.user.id])).rows[0];
  res.json({ prefs: r ? r.prefs : {}, widgets: WIDGETS, options: Object.fromEntries(Object.entries(PREF_KEYS).map(([k, v]) => [k, v])) });
}));
router.put('/prefs', requireUser, wrap(async (req, res) => {
  const b = req.body || {}; const clean = {};
  for (const [k, allowed] of Object.entries(PREF_KEYS)) {
    if (b[k] === undefined) continue;
    if (k === 'widgets') { if (!Array.isArray(b.widgets)) throw new AppError('widgets must be a list', 400); clean.widgets = b.widgets.filter((w) => WIDGETS.includes(w)); } else if (k === 'start') { if (!START.has(b.start)) throw new AppError('Unknown start page', 400); clean.start = b.start; } else if (!allowed.includes(b[k])) throw new AppError(`Invalid ${k}`, 400); else clean[k] = b[k];
  }
  const r = await db.query(`INSERT INTO user_prefs (user_id, prefs) VALUES ($1,$2::jsonb) ON CONFLICT (user_id) DO UPDATE SET prefs = user_prefs.prefs || $2::jsonb, updated_at=now() RETURNING prefs`, [req.user.id, JSON.stringify(clean)]);
  res.json({ prefs: r.rows[0].prefs });
}));

// ---- goals ----
router.get('/goals', requireUser, wrap(async (req, res) => res.json((await db.query('SELECT id,title,target,saved,due,done,created_at FROM user_goals WHERE user_id=$1 ORDER BY done, id DESC LIMIT 50', [req.user.id])).rows)));
router.post('/goals', requireUser, wrap(async (req, res) => {
  const b = req.body || {}; const title = String(b.title || '').trim().slice(0, 80); const target = num(b.target);
  if (title.length < 2) throw new AppError('Give the goal a name', 400);
  if (!(target > 0) || target > 10000000) throw new AppError('Enter a target amount above 0', 400);
  if ((await db.query('SELECT count(*)::int c FROM user_goals WHERE user_id=$1 AND NOT done', [req.user.id])).rows[0].c >= 20) throw new AppError('You can keep up to 20 active goals', 400);
  const due = /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : null;
  res.json((await db.query('INSERT INTO user_goals (user_id,title,target,due) VALUES ($1,$2,$3,$4) RETURNING id,title,target,saved,due,done', [req.user.id, title, target, due])).rows[0]);
}));
router.put('/goals/:id', requireUser, wrap(async (req, res) => {
  const b = req.body || {}; const sets = []; const vals = [req.user.id, parseInt(req.params.id, 10)];
  if (b.saved !== undefined) { const s = num(b.saved); if (!(s >= 0)) throw new AppError('Invalid saved amount', 400); vals.push(s); sets.push(`saved=$${vals.length}`); }
  if (b.done !== undefined) { vals.push(Boolean(b.done)); sets.push(`done=$${vals.length}`); }
  if (b.title !== undefined) { vals.push(String(b.title).trim().slice(0, 80)); sets.push(`title=$${vals.length}`); }
  if (!sets.length) throw new AppError('Nothing to change', 400);
  const r = await db.query(`UPDATE user_goals SET ${sets.join(',')} WHERE user_id=$1 AND id=$2 RETURNING id,title,target,saved,due,done`, vals);
  if (!r.rows[0]) throw new AppError('Goal not found', 404); res.json(r.rows[0]);
}));
router.delete('/goals/:id', requireUser, wrap(async (req, res) => { await db.query('DELETE FROM user_goals WHERE user_id=$1 AND id=$2', [req.user.id, parseInt(req.params.id, 10)]); res.json({ ok: true }); }));

// ---- private notes ----
router.get('/notes', requireUser, wrap(async (req, res) => res.json((await db.query('SELECT id,body,pinned,created_at FROM user_notes WHERE user_id=$1 ORDER BY pinned DESC, id DESC LIMIT 100', [req.user.id])).rows)));
router.post('/notes', requireUser, wrap(async (req, res) => {
  const body = String((req.body || {}).body || '').trim().slice(0, 1000); if (!body) throw new AppError('Write something first', 400);
  if ((await db.query('SELECT count(*)::int c FROM user_notes WHERE user_id=$1', [req.user.id])).rows[0].c >= 100) throw new AppError('You can keep up to 100 notes', 400);
  res.json((await db.query('INSERT INTO user_notes (user_id, body) VALUES ($1,$2) RETURNING id,body,pinned,created_at', [req.user.id, body])).rows[0]);
}));
router.put('/notes/:id', requireUser, wrap(async (req, res) => {
  const r = await db.query('UPDATE user_notes SET pinned=$3 WHERE user_id=$1 AND id=$2 RETURNING id,body,pinned', [req.user.id, parseInt(req.params.id, 10), Boolean((req.body || {}).pinned)]);
  if (!r.rows[0]) throw new AppError('Note not found', 404); res.json(r.rows[0]);
}));
router.delete('/notes/:id', requireUser, wrap(async (req, res) => { await db.query('DELETE FROM user_notes WHERE user_id=$1 AND id=$2', [req.user.id, parseInt(req.params.id, 10)]); res.json({ ok: true }); }));

// ---- favourite gift card brands ----
router.get('/favorites', requireUser, wrap(async (req, res) => res.json((await db.query(`SELECT f.ref, b.name, b.category FROM user_favorites f LEFT JOIN gift_brands b ON b.slug=f.ref WHERE f.user_id=$1 ORDER BY f.created_at DESC LIMIT 100`, [req.user.id])).rows)));
router.get('/brands', requireUser, wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40).replace(/[%_\\]/g, '');
  res.json((await db.query(`SELECT b.slug, b.name, b.image_ext, (f.ref IS NOT NULL) AS fav FROM gift_brands b LEFT JOIN user_favorites f ON f.ref=b.slug AND f.user_id=$1 WHERE b.active AND ($2='' OR b.name ILIKE '%'||$2||'%') ORDER BY (f.ref IS NOT NULL) DESC, b.sort_order, b.name LIMIT 60`, [req.user.id, q])).rows);
}));
router.post('/favorites/toggle', requireUser, wrap(async (req, res) => {
  const ref = String((req.body || {}).ref || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80); if (!ref) throw new AppError('Choose a brand', 400);
  if (!(await db.query('SELECT 1 FROM gift_brands WHERE slug=$1', [ref])).rows[0]) throw new AppError('Brand not found', 404);
  const del = await db.query('DELETE FROM user_favorites WHERE user_id=$1 AND ref=$2 RETURNING ref', [req.user.id, ref]);
  if (del.rows[0]) return res.json({ favorite: false });
  await db.query('INSERT INTO user_favorites (user_id, ref) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, ref]); res.json({ favorite: true });
}));

// ---- feedback and feature requests ----
router.post('/feedback', requireUser, wrap(async (req, res) => {
  const b = req.body || {}; const body = String(b.body || '').trim().slice(0, 1500); if (body.length < 5) throw new AppError('Please write at least a few words', 400);
  const kind = ['feedback', 'feature', 'bug'].includes(b.kind) ? b.kind : 'feedback'; const rating = Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5 ? b.rating : null;
  if ((await db.query(`SELECT count(*)::int c FROM user_feedback WHERE user_id=$1 AND created_at > now() - interval '1 day'`, [req.user.id])).rows[0].c >= 5) throw new AppError('You have sent a lot today. Please try again tomorrow.', 429);
  const r = (await db.query('INSERT INTO user_feedback (user_id,kind,rating,body) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, kind, rating, body])).rows[0];
  try { require('../services/realtime').toAdmins('feedback', { id: r.id, kind }); } catch { /* realtime is optional */ }
  res.json({ ok: true, id: r.id });
}));
router.get('/feedback', requireUser, wrap(async (req, res) => res.json((await db.query('SELECT id,kind,rating,body,status,admin_note,created_at FROM user_feedback WHERE user_id=$1 ORDER BY id DESC LIMIT 30', [req.user.id])).rows)));

// ---- monthly summary + achievements ----
const BADGES = [
  ['first_listing', 'First listing', 'Submit your first listing', (s) => s.listings >= 1, (s) => [s.listings, 1]],
  ['ten_listings', 'Ten listings', 'Submit 10 listings', (s) => s.listings >= 10, (s) => [s.listings, 10]],
  ['fifty_listings', 'Fifty listings', 'Submit 50 listings', (s) => s.listings >= 50, (s) => [s.listings, 50]],
  ['first_paid', 'First payment', 'Get one listing paid', (s) => s.paid >= 1, (s) => [s.paid, 1]],
  ['ten_paid', 'Ten paid', 'Get 10 listings paid', (s) => s.paid >= 10, (s) => [s.paid, 10]],
  ['first_withdraw', 'First payout', 'Complete a withdrawal', (s) => s.withdrawals >= 1, (s) => [s.withdrawals, 1]],
  ['earn_1k', 'Earned 1,000', 'Lifetime earnings of 1,000', (s) => s.earned >= 1000, (s) => [s.earned, 1000]],
  ['earn_10k', 'Earned 10,000', 'Lifetime earnings of 10,000', (s) => s.earned >= 10000, (s) => [s.earned, 10000]],
  ['earn_1l', 'Earned 1 lakh', 'Lifetime earnings of 1,00,000', (s) => s.earned >= 100000, (s) => [s.earned, 100000]],
  ['referrer', 'Referrer', 'Refer a friend', (s) => s.referrals >= 1, (s) => [s.referrals, 1]],
  ['super_referrer', 'Super referrer', 'Refer 10 friends', (s) => s.referrals >= 10, (s) => [s.referrals, 10]],
  ['goal_getter', 'Goal getter', 'Complete a savings goal', (s) => s.goals_done >= 1, (s) => [s.goals_done, 1]],
  ['streak_3', '3-day streak', 'Submit on 3 days in a row', (s) => s.streak >= 3, (s) => [s.streak, 3]],
  ['streak_7', '7-day streak', 'Submit on 7 days in a row', (s) => s.streak >= 7, (s) => [s.streak, 7]],
];
router.get('/summary', requireUser, wrap(async (req, res) => {
  const id = req.user.id;
  const months = (await db.query(`SELECT to_char(date_trunc('month', created_at),'YYYY-MM') m,
      coalesce(sum(amount) FILTER (WHERE type IN ('listing_payment','referral_reward') AND status='completed'),0)::float earned,
      count(*) FILTER (WHERE type='listing_payment')::int paid
    FROM transactions WHERE user_id=$1 AND created_at > date_trunc('month', now()) - interval '11 months' GROUP BY 1 ORDER BY 1`, [id])).rows;
  const wdm = (await db.query(`SELECT to_char(date_trunc('month', created_at),'YYYY-MM') m, coalesce(sum(amount) FILTER (WHERE status='paid'),0)::float withdrawn FROM withdrawals WHERE user_id=$1 AND created_at > date_trunc('month', now()) - interval '11 months' GROUP BY 1`, [id])).rows;
  const wmap = new Map(wdm.map((r) => [r.m, r.withdrawn])); const mmap = new Map(months.map((r) => [r.m, r]));
  const series = []; const d = new Date(); d.setUTCDate(1);
  for (let i = 11; i >= 0; i--) { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); const m = t.toISOString().slice(0, 7); const r = mmap.get(m) || {}; series.push({ month: m, earned: r.earned || 0, paid: r.paid || 0, withdrawn: wmap.get(m) || 0 }); }
  const one = async (q) => (await db.query(q, [id])).rows[0];
  const l = await one(`SELECT count(*)::int total, count(*) FILTER (WHERE status='paid')::int paid, count(*) FILTER (WHERE status='approved')::int approved, count(*) FILTER (WHERE status='rejected')::int rejected FROM listings WHERE user_id=$1`);
  const w = await one(`SELECT count(*) FILTER (WHERE status='paid')::int n FROM withdrawals WHERE user_id=$1`);
  const wal = await one(`SELECT lifetime_earnings::float e, available::float a, hold::float h, withdrawn::float w FROM wallets WHERE user_id=$1`) || { e: 0, a: 0, h: 0, w: 0 };
  const ref = await one(`SELECT count(*)::int n FROM referrals WHERE referrer_id=$1`);
  const goals = await one(`SELECT count(*) FILTER (WHERE done)::int n FROM user_goals WHERE user_id=$1`);
  const days = (await db.query(`SELECT DISTINCT (created_at AT TIME ZONE 'Asia/Kolkata')::date d FROM listings WHERE user_id=$1 ORDER BY d DESC LIMIT 60`, [id])).rows.map((r) => new Date(r.d.toISOString ? r.d : r.d).getTime());
  let streak = 0; const DAY = 86400000; const today = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })).getTime();
  let cur = days.length && (days[0] === today || days[0] === today - DAY) ? days[0] : null;
  for (const t of days) { if (cur !== null && t === cur) { streak++; cur -= DAY; } else if (cur !== null && t < cur) break; }
  const s = { listings: l.total, paid: l.paid, withdrawals: w.n, earned: wal.e, referrals: ref.n, goals_done: goals.n, streak };
  const badges = BADGES.map(([key, title, hint, ok, prog]) => { const [have, need] = prog(s); return { key, title, hint, earned: ok(s), progress: Math.min(1, Number(have) / need) }; });
  const xp = Math.floor(l.total * 10 + l.paid * 25 + w.n * 40 + ref.n * 30 + wal.e / 100); const level = Math.floor(Math.sqrt(xp / 20)) + 1;
  const next = 20 * level * level;
  res.json({ series, listings: l, wallet: wal, streak, badges, xp, level, next_level_xp: next, approval_rate: l.total ? Math.round(((l.paid + l.approved) / l.total) * 100) : null });
}));

module.exports = router;
