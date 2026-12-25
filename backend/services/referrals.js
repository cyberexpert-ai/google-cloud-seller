'use strict';
const crypto = require('crypto');
const db = require('../db');
const { notify } = require('./notify');

async function ensureCode(userId, q = db.pool) {
  const ex = (await q.query('SELECT code FROM referral_codes WHERE user_id=$1', [userId])).rows[0];
  if (ex) return ex.code;
  for (let i = 0; i < 5; i++) {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const r = await q.query('INSERT INTO referral_codes(user_id,code) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING code', [userId, code]);
    if (r.rowCount) return code;
    const again = (await q.query('SELECT code FROM referral_codes WHERE user_id=$1', [userId])).rows[0];
    if (again) return again.code;
  }
  throw new Error('could not allocate referral code');
}

// Called at registration. Self-referral is impossible (new user) and also blocked by CHECK constraint.
async function attach(newUserId, code, q = db.pool) {
  if (!code) return;
  const owner = (await q.query('SELECT user_id FROM referral_codes WHERE code=$1', [String(code).toUpperCase()])).rows[0];
  if (!owner || owner.user_id === newUserId) return;
  await q.query('INSERT INTO referrals(referrer_id,referred_id) VALUES ($1,$2) ON CONFLICT (referred_id) DO NOTHING', [owner.user_id, newUserId]);
}

// Qualifies when the referred user has N paid listings (setting), inside campaign limits. UNIQUE(referral_id) blocks duplicates.
async function checkQualification(c, referredId) {
  const ref = (await c.query('SELECT * FROM referrals WHERE referred_id=$1 AND NOT qualified FOR UPDATE', [referredId])).rows[0];
  if (!ref) return;
  if ((await db.getSetting('referral_enabled', true, c)) === false) return;
  const start = await db.getSetting('referral_campaign_start', null, c);
  const end = await db.getSetting('referral_campaign_end', null, c);
  const now = new Date();
  if ((start && now < new Date(start)) || (end && now > new Date(end))) return;
  const windowDays = await db.getSetting('referral_eligibility_days', null, c);
  if (windowDays && now - new Date(ref.created_at) > windowDays * 86400000) return;
  const need = Number(await db.getSetting('referral_min_listings', 1, c));
  const paid = Number((await c.query(`SELECT count(*) FROM listings WHERE user_id=$1 AND status='paid'`, [referredId])).rows[0].count);
  if (paid < need) return;
  const cap = Number(await db.getSetting('referral_max_rewards_per_user', 100, c));
  const given = Number((await c.query('SELECT count(*) FROM referral_rewards WHERE referrer_id=$1', [ref.referrer_id])).rows[0].count);
  await c.query('UPDATE referrals SET qualified=true, qualified_at=now() WHERE id=$1', [ref.id]);
  await notify(ref.referrer_id, 'referral_qualified', 'Referral qualified', 'One of your referrals just qualified.', { dedupeKey: `ref-q:${ref.id}`, q: c });
  if (given >= cap) return;
  const amount = Number(await db.getSetting('referral_reward', 10, c));
  const rw = await c.query('INSERT INTO referral_rewards(referral_id,referrer_id,amount) VALUES ($1,$2,$3) ON CONFLICT (referral_id) DO NOTHING RETURNING id', [ref.id, ref.referrer_id, amount]);
  if (rw.rowCount) {
    const wallet = require('./wallet');
    await wallet.credit(c, ref.referrer_id, amount, 'referral_reward', { idempotencyKey: `refrw:${ref.id}` });
    await notify(ref.referrer_id, 'referral_reward', 'Referral reward', `You earned ${amount} from a qualified referral.`, { dedupeKey: `ref-rw:${ref.id}`, q: c });
  }
}

async function stats(userId) {
  const code = await ensureCode(userId);
  const s = (await db.query(
    `SELECT count(*) total, count(*) FILTER (WHERE qualified) qualified FROM referrals WHERE referrer_id=$1`, [userId])).rows[0];
  const rewards = (await db.query('SELECT COALESCE(SUM(amount),0) paid FROM referral_rewards WHERE referrer_id=$1', [userId])).rows[0];
  const pendingCount = Number(s.total) - Number(s.qualified);
  return { code, total: Number(s.total), qualified: Number(s.qualified), pending_referrals: pendingCount, paid_rewards: Number(rewards.paid) };
}

async function leaderboard(limit = 10) {
  return (await db.query(
    `SELECT split_part(u.full_name,' ',1) AS name, count(*) FILTER (WHERE r.qualified) qualified, count(*) total
       FROM referrals r JOIN users u ON u.id=r.referrer_id GROUP BY u.id, u.full_name ORDER BY qualified DESC, total DESC LIMIT $1`, [limit])).rows;
}

module.exports = { ensureCode, attach, checkQualification, stats, leaderboard };
