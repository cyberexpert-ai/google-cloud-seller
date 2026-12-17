const crypto = require('crypto');
const { query } = require('../db');
const cfg = require('../../config');
const { sha256, token } = require('./crypto');

// Telegram Login Widget verification: https://core.telegram.org/widgets/login#checking-authorization
function verifyWidget(data, botToken = cfg.botToken, now = Date.now()) {
  if (!data || !data.hash || !data.id || !data.auth_date) return false;
  const { hash, ...rest } = data;
  const str = Object.keys(rest).sort().map((k) => `${k}=${rest[k]}`).join('\n');
  const secret = crypto.createHash('sha256').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(str).digest('hex');
  const a = Buffer.from(calc);
  const b = Buffer.from(String(hash));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return now / 1000 - Number(rest.auth_date) < 86400;
}

async function createSession(userId, req) {
  const t = token();
  await query(
    `INSERT INTO user_sessions(user_id, token_hash, ip, user_agent, expires_at)
     VALUES($1,$2,$3,$4, now() + interval '7 days')`,
    [userId, sha256(t), req.ip, (req.get('user-agent') || '').slice(0, 200)]
  );
  return t;
}
async function sessionUser(t) {
  const { rows } = await query(
    'SELECT u.* FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash=$1 AND s.expires_at > now()', [sha256(t)]);
  return rows[0] || null;
}
const destroySession = (t) => query('DELETE FROM user_sessions WHERE token_hash=$1', [sha256(t)]);

async function createLoginCode(userId) {
  await query('UPDATE login_codes SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [userId]);
  const code = crypto.randomInt(0, 1e8).toString().padStart(8, '0');
  await query("INSERT INTO login_codes(user_id, code_hash, expires_at) VALUES($1,$2, now() + interval '5 minutes')", [userId, sha256(code)]);
  return code;
}
async function consumeLoginCode(code) {
  const { rows } = await query(
    'UPDATE login_codes SET used_at=now() WHERE code_hash=$1 AND used_at IS NULL AND expires_at > now() RETURNING user_id',
    [sha256(String(code).trim())]
  );
  return rows[0]?.user_id || null;
}

module.exports = { verifyWidget, createSession, sessionUser, destroySession, createLoginCode, consumeLoginCode };
