const cfg = require('../../config');
const { query } = require('../db');
const { AppError } = require('../errors');
const settings = require('./settings');
const audit = require('./audit');
const v = require('../validators');

async function isAdmin(telegramId) {
  if (!telegramId) return false;
  if (cfg.adminChatId && String(telegramId) === cfg.adminChatId) return true;
  const { rows } = await query('SELECT 1 FROM admin_users WHERE telegram_id=$1 AND active', [telegramId]);
  return rows.length > 0;
}
const seedAdmin = async () => {
  if (cfg.adminChatId) await query("INSERT INTO admin_users(telegram_id, role) VALUES($1,'superadmin') ON CONFLICT (telegram_id) DO NOTHING", [cfg.adminChatId]);
};

async function stats() {
  const one = async (sql, p) => (await query(sql, p)).rows[0];
  const users = await one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE last_active_at > now() - interval '7 days')::int AS active,
     count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS today FROM users`);
  const l = await one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status IN ('pending_review','under_review'))::int AS pending,
     count(*) FILTER (WHERE status='approved')::int AS approved, count(*) FILTER (WHERE status='paid')::int AS paid,
     count(*) FILTER (WHERE status='rejected')::int AS rejected, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS today FROM listings`);
  const w = await one(`SELECT COALESCE(sum(total_earned),0) AS earnings, COALESCE(sum(withdrawn),0) AS withdrawn,
     COALESCE(sum(pending_withdrawal),0) AS pending_wd, COALESCE(sum(hold),0) AS hold, COALESCE(sum(available),0) AS available FROM wallets`);
  const wd = await one("SELECT count(*) FILTER (WHERE status IN ('pending','processing','approved'))::int AS open, count(*)::int AS total FROM withdrawals");
  const rr = await one("SELECT COALESCE(sum(amount) FILTER (WHERE status='credited'),0) AS credited, COALESCE(sum(amount) FILTER (WHERE status='pending'),0) AS pending FROM referral_rewards");
  return {
    total_users: users.total, active_users_7d: users.active, new_users_today: users.today,
    total_listings: l.total, pending_listings: l.pending, approved_listings: l.approved, paid_listings: l.paid, rejected_listings: l.rejected, listings_today: l.today,
    total_earnings: Number(w.earnings), total_withdrawn: Number(w.withdrawn), pending_withdrawal_amount: Number(w.pending_wd),
    pending_withdrawals: wd.open, total_withdrawal_requests: wd.total,
    hold_balance: Number(w.hold), available_balance: Number(w.available),
    referral_rewards_paid: Number(rr.credited), referral_rewards_pending: Number(rr.pending),
  };
}

async function report(period = 'daily') {
  const trunc = period === 'monthly' ? 'month' : 'day';
  const span = period === 'monthly' ? '12 months' : '14 days';
  const { rows } = await query(
    `WITH d AS (SELECT date_trunc('${trunc}', g) AS t FROM generate_series(now() - interval '${span}', now(), interval '1 ${trunc}') g)
     SELECT to_char(d.t, '${trunc === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'}') AS period,
       (SELECT count(*)::int FROM users WHERE date_trunc('${trunc}', created_at)=d.t) AS new_users,
       (SELECT count(*)::int FROM listings WHERE date_trunc('${trunc}', created_at)=d.t) AS listings,
       (SELECT count(*)::int FROM listings WHERE status IN ('approved','paid') AND date_trunc('${trunc}', updated_at)=d.t) AS approved,
       (SELECT COALESCE(sum(amount),0) FROM withdrawals WHERE status='paid' AND date_trunc('${trunc}', paid_at)=d.t) AS withdrawals_paid
     FROM d ORDER BY d.t DESC`);
  return rows.map((r) => ({ ...r, withdrawals_paid: Number(r.withdrawals_paid) }));
}

async function searchUsers(q) {
  q = v.text(q);
  if (!q) return (await query('SELECT id, telegram_id, username, first_name, status, created_at FROM users ORDER BY created_at DESC LIMIT 30')).rows;
  const isNum = /^\d+$/.test(q);
  const { rows } = await query(
    `SELECT id, telegram_id, username, first_name, status, created_at FROM users
     WHERE ${isNum ? 'telegram_id = $1::bigint' : 'username ILIKE $1 OR first_name ILIKE $1'} ORDER BY created_at DESC LIMIT 30`,
    [isNum ? q : '%' + q.replace(/^@/, '').replace(/[%_\\]/g, '\\$&') + '%']);
  return rows;
}

async function userDetail(id) {
  const { rows: [u] } = await query('SELECT id, telegram_id, username, first_name, last_name, status, status_reason, created_at, last_active_at, bot_blocked FROM users WHERE id=$1', [id]);
  if (!u) throw new AppError('User not found', 404);
  const wallet = (await query('SELECT * FROM wallets WHERE user_id=$1', [id])).rows[0];
  const listings = (await query('SELECT id, listing_code, project_name, status, payment_amount, created_at FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [id])).rows;
  const txns = (await query('SELECT txn_number, type, direction, amount, status, description, created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [id])).rows;
  const history = (await query('SELECT from_status, to_status, reason, changed_by, created_at FROM user_status_history WHERE user_id=$1 ORDER BY created_at DESC', [id])).rows;
  const notes = (await query("SELECT note, admin_telegram_id, created_at FROM admin_notes WHERE target_type='user' AND target_id=$1 ORDER BY created_at DESC", [id])).rows;
  const activity = (await query('SELECT action, meta, created_at FROM user_activity WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30', [id])).rows;
  return { user: u, wallet, listings, transactions: txns, status_history: history, notes, activity };
}

async function addNote(targetType, targetId, note, adminTg) {
  note = v.text(note);
  if (note.length < 2) throw new AppError('Note is empty');
  await query('INSERT INTO admin_notes(target_type, target_id, note, admin_telegram_id) VALUES($1,$2,$3,$4)', [targetType, targetId, note.slice(0, 1000), String(adminTg)]);
  await audit.log(null, { adminTg, action: 'note_add', targetType, targetId });
}

async function listWithdrawals(status) {
  const { rows } = await query(
    `SELECT w.id, w.amount, w.fee, w.net_amount, w.method, w.details_mask, w.status, w.payment_reference, w.rejection_reason, w.created_at, u.telegram_id, u.username
     FROM withdrawals w JOIN users u ON u.id=w.user_id ${status ? 'WHERE w.status=$1' : ''} ORDER BY w.created_at DESC LIMIT 100`, status ? [status] : []);
  return rows;
}
// Full payout details are only ever decrypted for admins, and every view is audit-logged.
async function withdrawalDetail(id, adminTg) {
  const { rows: [w] } = await query('SELECT w.*, u.telegram_id, u.username FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.id=$1', [id]);
  if (!w) throw new AppError('Withdrawal not found', 404);
  const { decrypt } = require('./crypto');
  await audit.log(null, { adminTg, action: 'withdrawal_view_details', targetType: 'withdrawal', targetId: id });
  const { details_enc, ...rest } = w;
  return { ...rest, details: JSON.parse(decrypt(details_enc)) };
}

async function pricingRules() { return (await query('SELECT * FROM pricing_rules ORDER BY category, min_age_days')).rows; }
async function upsertRule(r, adminTg) {
  const cat = v.text(r.category);
  const min = parseInt(r.min_age_days ?? 0, 10), max = parseInt(r.max_age_days ?? 30, 10);
  const base = Number(r.base_price), red = Number(r.reduction_percent || 0), bonus = Number(r.bonus || 0);
  if (!cat || cat.length > 60) throw new AppError('Category is required');
  if (![min, max, base, red, bonus].every(Number.isFinite) || min < 0 || max < min || base < 0 || red < 0 || red > 100 || bonus < 0) throw new AppError('Invalid pricing values');
  const { rows: [row] } = await query(
    `INSERT INTO pricing_rules(category, base_price, min_age_days, max_age_days, reduction_percent, bonus, active)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (category, min_age_days) DO UPDATE SET base_price=$2, max_age_days=$4, reduction_percent=$5, bonus=$6, active=$7 RETURNING *`,
    [cat, base, min, max, red, bonus, r.active !== false]);
  await audit.log(null, { adminTg, action: 'pricing_upsert', targetType: 'pricing_rule', targetId: row.id, details: r });
  return row;
}
async function deleteRule(id, adminTg) {
  await query('DELETE FROM pricing_rules WHERE id=$1', [id]);
  await audit.log(null, { adminTg, action: 'pricing_delete', targetType: 'pricing_rule', targetId: id });
}

async function updateTutorial(slug, f, adminTg) {
  const imgs = Array.isArray(f.image_urls) ? f.image_urls.map(String).filter((u) => /^https:\/\//.test(u)).slice(0, 10) : null;
  const video = f.video_url ? String(f.video_url).trim() : null;
  if (video && !/^https:\/\//.test(video)) throw new AppError('Video URL must start with https://');
  const { rows: [t] } = await query(
    `UPDATE tutorials SET title=COALESCE($2,title), description=COALESCE($3,description), instructions=COALESCE($4,instructions),
       video_url=$5, image_urls=COALESCE($6,image_urls) WHERE slug=$1 RETURNING *`,
    [slug, f.title || null, f.description ?? null, f.instructions ?? null, video, imgs]);
  if (!t) throw new AppError('Tutorial not found', 404);
  await audit.log(null, { adminTg, action: 'tutorial_update', targetType: 'tutorial', targetId: t.id });
  return t;
}

async function syncStatus() {
  const q1 = async (s) => (await query(s)).rows;
  const notif = await q1("SELECT delivery_status, count(*)::int AS n FROM notifications WHERE created_at > now() - interval '24 hours' GROUP BY 1");
  const src = await q1("SELECT source, count(*)::int AS n FROM listings WHERE created_at > now() - interval '24 hours' GROUP BY 1");
  const blocked = (await q1('SELECT count(*)::int AS n FROM users WHERE bot_blocked'))[0].n;
  const stuck = (await q1("SELECT count(*)::int AS n FROM broadcasts WHERE status IN ('sending','interrupted')"))[0].n;
  const tg = require('./notify').getTelegram();
  let webhook = null;
  try { if (tg) { const w = await tg.getWebhookInfo(); webhook = { url: w.url || null, pending: w.pending_update_count, last_error: w.last_error_message || null }; } } catch (e) { webhook = { error: e.message }; }
  const mismatch = (await q1(`SELECT (SELECT count(*) FROM wallets w WHERE w.available < 0 OR w.hold < 0)::int AS bad_wallets,
     (SELECT count(*) FROM listings l WHERE l.status IN ('approved','paid') AND l.payment_amount IS NULL)::int AS approved_without_amount`))[0];
  return { notifications_24h: notif, listings_by_source_24h: src, users_blocking_bot: blocked, broadcasts_needing_attention: stuck, webhook, consistency: mismatch, database: 'ok', server_time: new Date().toISOString() };
}

module.exports = { isAdmin, seedAdmin, stats, report, searchUsers, userDetail, addNote, listWithdrawals, withdrawalDetail, pricingRules, upsertRule, deleteRule, updateTutorial, syncStatus };
