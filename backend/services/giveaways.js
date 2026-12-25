'use strict';
// Giveaways: progress is computed from real data (approved/paid listings and qualified referrals inside the giveaway window).
const db = require('../db');
const ids = require('./ids');
const { notify } = require('./notify');
const { AppError } = require('./wallet');

const PERIODS = ['daily', 'weekly', 'monthly', 'custom'];
const CRITERIA = { sell_count: 'Sell N services', sell_amount: 'Earn N from services', referrals: 'Refer N people', leaderboard: 'Top sellers (leaderboard)', lottery: 'Lucky draw among qualifiers' };
const FIELD_TYPES = ['text', 'textarea', 'phone', 'pincode', 'email'];

const mask = (name) => { const p = String(name || 'User').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };

/** score of every user for a giveaway window, highest first */
async function scores(g, { limit = 100, userId = null } = {}) {
  const w = [g.starts_at, g.ends_at];
  let sql;
  if (g.criteria === 'sell_amount') {
    sql = `SELECT u.id user_id,u.full_name,COALESCE(SUM(l.price),0) score,MIN(l.created_at) first_at FROM listings l JOIN users u ON u.id=l.user_id WHERE l.status IN ('approved','paid') AND l.created_at BETWEEN $1 AND $2 GROUP BY u.id`;
  } else if (g.criteria === 'referrals') {
    sql = `SELECT u.id user_id,u.full_name,count(*) score,MIN(r.qualified_at) first_at FROM referrals r JOIN users u ON u.id=r.referrer_id WHERE r.qualified AND r.qualified_at BETWEEN $1 AND $2 GROUP BY u.id`;
  } else {
    sql = `SELECT u.id user_id,u.full_name,count(*) score,MIN(l.created_at) first_at FROM listings l JOIN users u ON u.id=l.user_id WHERE l.status IN ('approved','paid') AND l.created_at BETWEEN $1 AND $2 GROUP BY u.id`;
  }
  const rows = (await db.query(`${sql} HAVING true ORDER BY score DESC, first_at ASC LIMIT ${Number(limit) || 100}`, w)).rows;
  let mine = null;
  if (userId) {
    const all = (await db.query(`SELECT user_id, score FROM (${sql} ORDER BY score DESC) s`, w)).rows;
    const idx = all.findIndex((r) => r.user_id === userId);
    mine = { score: idx >= 0 ? Number(all[idx].score) : 0, rank: idx >= 0 ? idx + 1 : null };
  }
  return { rows: rows.map((r, i) => ({ rank: i + 1, user_id: r.user_id, name: mask(r.full_name), score: Number(r.score) })), mine };
}

const publicGiveaway = (g, extra = {}) => ({
  code: g.code, title: g.title, description: g.description, period: g.period, criteria: g.criteria, criteria_label: CRITERIA[g.criteria], target: Number(g.target),
  winners_count: g.winners_count, starts_at: g.starts_at, ends_at: g.ends_at, prize_title: g.prize_title, prize_description: g.prize_description,
  image_url: g.image_path ? `/media/${g.image_path}` : null, status: g.status, ...extra,
});

async function listActive(userId) {
  const rows = (await db.query(`SELECT * FROM giveaways WHERE status IN ('active','ended') AND starts_at<=now()+interval '30 days' ORDER BY (status='active') DESC, ends_at ASC LIMIT 100`)).rows;
  const out = [];
  for (const g of rows) {
    const s = g.status === 'active' ? await scores(g, { limit: 1, userId }) : { mine: null };
    const my = s.mine ? { score: s.mine.score, rank: s.mine.rank, qualified: !['leaderboard'].includes(g.criteria) && s.mine.score >= Number(g.target) } : null;
    out.push(publicGiveaway(g, { my_progress: my, seconds_left: Math.max(0, Math.floor((new Date(g.ends_at) - Date.now()) / 1000)) }));
  }
  return out;
}

async function detail(code, userId) {
  const g = (await db.query(`SELECT * FROM giveaways WHERE code=$1 AND status IN ('active','ended')`, [code])).rows[0];
  if (!g) throw new AppError('Giveaway not found', 404);
  const s = await scores(g, { limit: 10, userId });
  const winners = (await db.query(`SELECT w.position, u.full_name, w.status FROM giveaway_winners w JOIN users u ON u.id=w.user_id WHERE w.giveaway_id=$1 AND w.show_public ORDER BY w.position`, [g.id])).rows.map((x) => ({ position: x.position, name: mask(x.full_name) }));
  return publicGiveaway(g, { leaderboard: s.rows.map(({ user_id, ...r }) => r), my_progress: s.mine, winners, winner_fields: g.winner_fields, require_photo: g.require_photo });
}

/** Overall leaderboard for day / week / month / all-time by approved listings. */
async function leaderboard(period, userId) {
  const since = { day: "now() - interval '1 day'", week: "now() - interval '7 days'", month: "now() - interval '30 days'", all: "'-infinity'::timestamptz" }[period] || "now() - interval '7 days'";
  const sql = `SELECT u.id user_id,u.full_name,count(*) listings,COALESCE(SUM(l.price),0) earned FROM listings l JOIN users u ON u.id=l.user_id WHERE l.status IN ('approved','paid') AND l.created_at >= ${since} GROUP BY u.id ORDER BY listings DESC, earned DESC`;
  const all = (await db.query(sql)).rows;
  const rows = all.slice(0, 50).map((r, i) => ({ rank: i + 1, name: mask(r.full_name), listings: Number(r.listings), earned: Number(r.earned) }));
  const idx = userId ? all.findIndex((r) => r.user_id === userId) : -1;
  return { period, rows, mine: idx >= 0 ? { rank: idx + 1, listings: Number(all[idx].listings), earned: Number(all[idx].earned) } : null };
}

/** Pick winners and notify them. Safe to call once; a second call is refused. */
async function finalize(giveawayId, { adminId } = {}) {
  const g = (await db.query('SELECT * FROM giveaways WHERE id=$1', [giveawayId])).rows[0];
  if (!g) throw new AppError('Giveaway not found', 404);
  if (g.status === 'ended') throw new AppError('This giveaway is already finalised', 409);
  if (g.status === 'cancelled') throw new AppError('This giveaway was cancelled', 409);
  const s = await scores(g, { limit: 1000 });
  let picked;
  if (g.criteria === 'leaderboard') picked = s.rows.filter((r) => r.score > 0).slice(0, g.winners_count);
  else {
    const q = s.rows.filter((r) => r.score >= Number(g.target));
    if (g.criteria === 'lottery') { for (let i = q.length - 1; i > 0; i--) { const j = require('crypto').randomInt(i + 1); [q[i], q[j]] = [q[j], q[i]]; } }
    picked = q.slice(0, g.winners_count); // sell_count / sell_amount / referrals: first to qualify, best score first
  }
  await db.tx(async (c) => {
    await c.query(`UPDATE giveaways SET status='ended', updated_at=now() WHERE id=$1`, [g.id]);
    let pos = 1;
    for (const p of picked) {
      await c.query(`INSERT INTO giveaway_winners(code,giveaway_id,user_id,position,score) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (giveaway_id,user_id) DO NOTHING`, [ids.mixedId(10), g.id, p.user_id, pos++, p.score]);
    }
  });
  for (const p of picked) await notify(p.user_id, 'giveaway_won', 'You won a giveaway', `You won "${g.prize_title}" in "${g.title}". Open Giveaways > My prizes to share your delivery details.`, { dedupeKey: `gw-won:${g.id}` }).catch(() => {});
  return { winners: picked.length, qualified_total: s.rows.length };
}

async function addWinnerManually(giveawayId, email) {
  const g = (await db.query('SELECT * FROM giveaways WHERE id=$1', [giveawayId])).rows[0];
  if (!g) throw new AppError('Giveaway not found', 404);
  const u = (await db.query('SELECT id FROM users WHERE lower(email)=lower($1)', [String(email || '')])).rows[0];
  if (!u) throw new AppError('No user with that email', 404);
  const pos = Number((await db.query('SELECT COALESCE(MAX(position),0)+1 n FROM giveaway_winners WHERE giveaway_id=$1', [g.id])).rows[0].n);
  const r = await db.query(`INSERT INTO giveaway_winners(code,giveaway_id,user_id,position) VALUES ($1,$2,$3,$4) ON CONFLICT (giveaway_id,user_id) DO NOTHING RETURNING *`, [ids.mixedId(10), g.id, u.id, pos]);
  if (!r.rowCount) throw new AppError('This user is already a winner', 409);
  await notify(u.id, 'giveaway_won', 'You won a giveaway', `You won "${g.prize_title}" in "${g.title}". Open Giveaways > My prizes to share your delivery details.`, { dedupeKey: `gw-won:${g.id}` }).catch(() => {});
  return r.rows[0];
}

async function myPrizes(userId) {
  return (await db.query(`SELECT w.code,w.position,w.status,w.details,(w.photo_path IS NOT NULL) has_photo,w.reject_reason,w.admin_note,w.created_at,g.title,g.prize_title,g.prize_description,g.image_path,g.winner_fields,g.require_photo
     FROM giveaway_winners w JOIN giveaways g ON g.id=w.giveaway_id WHERE w.user_id=$1 ORDER BY w.created_at DESC`, [userId])).rows
    .map((r) => ({ ...r, image_url: r.image_path ? `/media/${r.image_path}` : null, image_path: undefined }));
}

/** The winner supplies the details the admin asked for (and an optional/required photo). Can be changed until the prize is shipped. */
async function submitDetails(userId, code, details, photoPath) {
  const w = (await db.query(`SELECT w.*, g.winner_fields, g.require_photo FROM giveaway_winners w JOIN giveaways g ON g.id=w.giveaway_id WHERE w.code=$1 AND w.user_id=$2`, [code, userId])).rows[0];
  if (!w) throw new AppError('Prize not found', 404);
  if (!['awaiting_details', 'details_submitted', 'rejected'].includes(w.status)) throw new AppError('Details can no longer be changed for this prize', 409);
  const clean = {};
  for (const f of w.winner_fields || []) {
    const v = String((details || {})[f.key] ?? '').trim().slice(0, 500);
    if (!v && f.required !== false) throw new AppError(`${f.label} is required`);
    if (v) clean[f.key] = v;
  }
  if (w.require_photo && !photoPath && !w.photo_path) throw new AppError('A photo is required');
  await db.query(`UPDATE giveaway_winners SET details=$2, photo_path=COALESCE($3,photo_path), status='details_submitted', reject_reason=NULL, updated_at=now() WHERE id=$1`, [w.id, clean, photoPath || null]);
  return { ok: true };
}
async function decline(userId, code, reason) {
  const r = String(reason || '').trim();
  if (r.length < 3) throw new AppError('Please give a reason');
  const w = (await db.query(`UPDATE giveaway_winners SET status='rejected', reject_reason=$3, admin_note=COALESCE(admin_note,'') || E'\nUser declined: ' || $3, updated_at=now() WHERE code=$1 AND user_id=$2 AND status IN ('awaiting_details','details_submitted','accepted','shipped') RETURNING id`, [code, userId, r.slice(0, 300)])).rows[0];
  if (!w) throw new AppError('This prize cannot be declined now', 409);
  return { ok: true };
}
async function confirmReceived(userId, code) {
  const w = (await db.query(`UPDATE giveaway_winners SET status='received', updated_at=now() WHERE code=$1 AND user_id=$2 AND status='shipped' RETURNING id`, [code, userId])).rows[0];
  if (!w) throw new AppError('Nothing to confirm', 409);
  return { ok: true };
}

/** 120 ready-made giveaway templates (period x criteria x target) the admin can create with one click. */
function presets() {
  const out = [];
  const prizes = { daily: 'Daily prize', weekly: 'Weekly prize', monthly: 'Monthly prize' };
  const spec = { daily: [1, 2, 3, 5, 10, 15, 20], weekly: [5, 10, 15, 25, 50, 75, 100], monthly: [20, 40, 60, 100, 200, 300, 500] };
  for (const period of ['daily', 'weekly', 'monthly']) {
    for (const t of spec[period]) out.push({ period, criteria: 'sell_count', target: t, title: `${period[0].toUpperCase() + period.slice(1)}: sell ${t}`, prize_title: prizes[period] });
    for (const t of spec[period]) out.push({ period, criteria: 'sell_amount', target: t * 100, title: `${period[0].toUpperCase() + period.slice(1)}: earn ${t * 100}`, prize_title: prizes[period] });
    for (const t of [1, 2, 3, 5, 10, 15, 20]) out.push({ period, criteria: 'referrals', target: t, title: `${period[0].toUpperCase() + period.slice(1)}: refer ${t}`, prize_title: prizes[period] });
    for (const n of [1, 2, 3, 5, 10, 20, 50]) out.push({ period, criteria: 'leaderboard', target: 1, winners_count: n, title: `${period[0].toUpperCase() + period.slice(1)} leaderboard top ${n}`, prize_title: prizes[period] });
    for (const t of [1, 2, 3, 5, 10, 15, 20]) out.push({ period, criteria: 'lottery', target: t, title: `${period[0].toUpperCase() + period.slice(1)} lucky draw (${t}+ sold)`, prize_title: prizes[period] });
  }
  return out;
}
function windowFor(period, from = new Date()) {
  const s = new Date(from); const e = new Date(from);
  if (period === 'daily') { s.setUTCHours(0, 0, 0, 0); e.setTime(s.getTime() + 86400000 - 1000); }
  else if (period === 'weekly') { const d = (s.getUTCDay() + 6) % 7; s.setUTCHours(0, 0, 0, 0); s.setUTCDate(s.getUTCDate() - d); e.setTime(s.getTime() + 7 * 86400000 - 1000); }
  else if (period === 'monthly') { s.setUTCHours(0, 0, 0, 0); s.setUTCDate(1); e.setTime(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1) - 1000); }
  else { e.setTime(s.getTime() + 7 * 86400000); }
  return { starts_at: s, ends_at: e };
}

module.exports = { PERIODS, CRITERIA, FIELD_TYPES, mask, scores, listActive, detail, leaderboard, finalize, addWinnerManually, myPrizes, submitDetails, decline, confirmReceived, presets, windowFor, publicGiveaway };
