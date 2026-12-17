const crypto = require('crypto');
const { query, tx } = require('../db');
const { AppError } = require('../errors');
const settings = require('./settings');
const audit = require('./audit');

const genCode = () => 'GCS' + crypto.randomBytes(3).toString('hex').toUpperCase();

async function upsertTelegramUser(from, { ref = null, isAdmin = false } = {}) {
  const found = await query('SELECT * FROM users WHERE telegram_id=$1', [from.id]);
  if (found.rows[0]) {
    const { rows: [u] } = await query(
      `UPDATE users SET username=$2, first_name=$3, last_name=$4, language_code=$5, last_active_at=now()
       WHERE id=$1 RETURNING *`,
      [found.rows[0].id, from.username || null, from.first_name || null, from.last_name || null, from.language_code || null]
    );
    return { user: u, isNew: false };
  }
  if (!isAdmin && !(await settings.get('registration_open'))) {
    throw new AppError('Registration is currently closed. Please try again later.', 403, 'REG_CLOSED');
  }
  return tx(async (c) => {
    const { rows: [u] } = await c.query(
      `INSERT INTO users(telegram_id, username, first_name, last_name, language_code, last_active_at)
       VALUES($1,$2,$3,$4,$5,now())
       ON CONFLICT (telegram_id) DO UPDATE SET last_active_at=now()
       RETURNING *, (xmax = 0) AS inserted`,
      [from.id, from.username || null, from.first_name || null, from.last_name || null, from.language_code || null]
    );
    const isNew = u.inserted;
    delete u.inserted;
    if (isNew) {
      await c.query('INSERT INTO wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING', [u.id]);
      for (let i = 0; i < 5; i++) {
        try {
          await c.query('SAVEPOINT rc');
          await c.query('INSERT INTO referral_codes(user_id, code) VALUES($1,$2)', [u.id, genCode()]);
          break;
        } catch (e) {
          await c.query('ROLLBACK TO SAVEPOINT rc');
          if (e.code !== '23505' || i === 4) throw e;
        }
      }
      if (ref) {
        // Only brand-new accounts can be referred; self and duplicate referrals are blocked by constraints.
        const { rows: [rc] } = await c.query(
          `SELECT rc.user_id FROM referral_codes rc JOIN users ru ON ru.id = rc.user_id
           WHERE rc.code=$1 AND ru.status='active'`, [String(ref).toUpperCase()]);
        if (rc && rc.user_id !== u.id) {
          await c.query('INSERT INTO referrals(referrer_id, referred_id) VALUES($1,$2) ON CONFLICT (referred_id) DO NOTHING', [rc.user_id, u.id]);
        }
      }
    }
    return { user: u, isNew };
  });
}

async function logActivity(userId, action, meta = {}) {
  await query('INSERT INTO user_activity(user_id, action, meta) VALUES($1,$2,$3)', [userId, action, JSON.stringify(meta)]).catch(() => {});
}

async function setStatus(userId, status, reason, adminTg) {
  if (!['active', 'suspended', 'banned'].includes(status)) throw new AppError('Invalid status');
  if (status !== 'active' && !(reason || '').trim()) throw new AppError('A reason is required');
  return tx(async (c) => {
    const { rows: [u] } = await c.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (!u) throw new AppError('User not found', 404);
    await c.query('UPDATE users SET status=$2, status_reason=$3 WHERE id=$1', [userId, status, status === 'active' ? null : reason]);
    await c.query('INSERT INTO user_status_history(user_id, from_status, to_status, reason, changed_by) VALUES($1,$2,$3,$4,$5)', [userId, u.status, status, reason || null, String(adminTg)]);
    await audit.log(c, { adminTg, action: 'user_status', targetType: 'user', targetId: userId, details: { from: u.status, to: status, reason } });
    return { ...u, status };
  });
}

const publicProfile = (u) => ({
  id: u.id, telegram_id: u.telegram_id, username: u.username, first_name: u.first_name,
  status: u.status, notify_prefs: u.notify_prefs, created_at: u.created_at,
});

module.exports = { upsertTelegramUser, logActivity, setStatus, publicProfile };
