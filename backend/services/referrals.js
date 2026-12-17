const { query, tx } = require('../db');
const settings = require('./settings');
const wallet = require('./wallet');
const notify = require('./notify');
const audit = require('./audit');
const { AppError } = require('../errors');
const { money } = require('./util');

async function checkQualification(referredId) {
  const st = await settings.getAll();
  const { rows: [ref] } = await query("SELECT * FROM referrals WHERE referred_id=$1 AND status='pending'", [referredId]);
  if (!ref) return null;
  const ageMs = Date.now() - new Date(ref.created_at).getTime();
  if (ageMs > Number(st.referral_eligibility_days) * 86400000) {
    await query("UPDATE referrals SET status='expired' WHERE id=$1 AND status='pending'", [ref.id]);
    return null;
  }
  const today = new Date().toISOString().slice(0, 10);
  if ((st.referral_campaign_start && today < st.referral_campaign_start) || (st.referral_campaign_end && today > st.referral_campaign_end)) return null;
  const statuses = st.referral_require_approved ? ['approved', 'paid'] : ['pending_review', 'under_review', 'approved', 'paid'];
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM listings WHERE user_id=$1 AND status = ANY($2)', [referredId, statuses]);
  if (n < Number(st.referral_required_listings)) return null;
  const cap = Number(st.referral_max_rewards_per_user);
  if (cap > 0) {
    const { rows: [{ c }] } = await query('SELECT count(*)::int AS c FROM referral_rewards WHERE user_id=$1 AND status <> $2', [ref.referrer_id, 'cancelled']);
    if (c >= cap) return null;
  }
  const reward = Number(st.referral_reward);
  const reward_row = await tx(async (c) => {
    const r = await c.query("UPDATE referrals SET status='qualified', qualified_at=now() WHERE id=$1 AND status='pending' RETURNING id", [ref.id]);
    if (!r.rowCount) return null;
    if (reward <= 0) return { none: true };
    const { rows: [rw] } = await c.query("INSERT INTO referral_rewards(referral_id, user_id, amount) VALUES($1,$2,$3) RETURNING *", [ref.id, ref.referrer_id, reward]);
    if (st.referral_auto_credit) {
      await wallet.creditReferral(c, ref.referrer_id, reward, rw.id);
      await c.query("UPDATE referral_rewards SET status='credited', credited_at=now() WHERE id=$1", [rw.id]);
      rw.status = 'credited';
    }
    return rw;
  });
  if (!reward_row) return null;
  await notify.toUser(ref.referrer_id, { type: 'referral_qualified', pref: 'referrals', title: 'Your referral qualified', lines: ['A user you invited completed the qualifying action.', reward_row.status === 'credited' ? `${money(reward)} was added to your available balance.` : 'Your reward is pending review.'] });
  return reward_row;
}

async function adminCreditReward(rewardId, adminTg) {
  const rw = await tx(async (c) => {
    const { rows: [r] } = await c.query('SELECT * FROM referral_rewards WHERE id=$1 FOR UPDATE', [rewardId]);
    if (!r) throw new AppError('Reward not found', 404);
    if (r.status !== 'pending') throw new AppError('Reward is not pending', 409);
    await wallet.creditReferral(c, r.user_id, Number(r.amount), r.id);
    await c.query("UPDATE referral_rewards SET status='credited', credited_at=now() WHERE id=$1", [r.id]);
    await audit.log(c, { adminTg, action: 'referral_credit', targetType: 'referral_reward', targetId: r.id, details: { amount: r.amount } });
    return r;
  });
  await notify.toUser(rw.user_id, { type: 'referral_credited', pref: 'referrals', title: 'Referral reward credited', lines: [`${money(rw.amount)} was added to your available balance.`] });
}

async function stats(userId) {
  const { rows: [code] } = await query('SELECT code FROM referral_codes WHERE user_id=$1', [userId]);
  const { rows: [s] } = await query(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status='qualified')::int AS qualified FROM referrals WHERE referrer_id=$1`, [userId]);
  const { rows: [r] } = await query(
    `SELECT COALESCE(sum(amount) FILTER (WHERE status='pending'),0) AS pending, COALESCE(sum(amount) FILTER (WHERE status='credited'),0) AS paid
     FROM referral_rewards WHERE user_id=$1`, [userId]);
  const st = await settings.getAll();
  const web = st.website_url;
  return {
    code: code?.code, total_referrals: s.total, qualified_referrals: s.qualified,
    pending_rewards: Number(r.pending), paid_rewards: Number(r.paid),
    bot_link: `https://t.me/${st.bot_username}?start=ref_${code?.code}`,
    web_link: web ? `${web}/register.html?ref=${code?.code}` : null,
    reward_per_referral: Number(st.referral_reward), required_listings: Number(st.referral_required_listings),
  };
}

async function leaderboard(limit = 10) {
  const { rows } = await query(
    `SELECT u.first_name, u.username, count(*)::int AS qualified
     FROM referrals r JOIN users u ON u.id = r.referrer_id WHERE r.status='qualified'
     GROUP BY u.id ORDER BY qualified DESC, min(r.qualified_at) LIMIT $1`, [limit]);
  return rows.map((r, i) => {
    const n = r.first_name || r.username || 'User';
    return { rank: i + 1, name: n.slice(0, 1) + '•••', qualified: r.qualified };
  });
}

module.exports = { checkQualification, adminCreditReward, stats, leaderboard };
