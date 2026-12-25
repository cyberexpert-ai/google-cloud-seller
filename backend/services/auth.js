'use strict';
const argon2 = require('argon2');
const db = require('../db');
const config = require('../../config');
const { sha256, randomToken } = require('./crypto');
const { AppError } = require('./wallet');
const referrals = require('./referrals');
const { notify } = require('./notify');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const hash = (pw) => argon2.hash(pw, { type: argon2.argon2id });

function validatePassword(pw) {
  if (!pw || pw.length < 8) throw new AppError('Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new AppError('Password needs letters and numbers');
}

async function register({ fullName, email, password, confirmPassword, ref }) {
  if (await db.getSetting('registration_open', true) === false) throw new AppError('Registration is closed', 403);
  email = String(email || '').trim().toLowerCase();
  if (!fullName || fullName.trim().length < 2) throw new AppError('Full name required');
  if (!EMAIL_RE.test(email)) throw new AppError('Invalid email address');
  if (password !== confirmPassword) throw new AppError('Passwords do not match');
  validatePassword(password);
  const pwHash = await hash(password);
  let user;
  try {
    user = await db.tx(async (c) => {
      const u = (await c.query('INSERT INTO users(full_name,email,password_hash) VALUES ($1,$2,$3) RETURNING id,full_name,email', [fullName.trim(), email, pwHash])).rows[0];
      await c.query('INSERT INTO wallets(user_id) VALUES ($1)', [u.id]);
      await c.query('INSERT INTO notification_preferences(user_id) VALUES ($1)', [u.id]);
      await referrals.ensureCode(u.id, c);
      await referrals.attach(u.id, ref, c);
      const token = randomToken();
      await c.query(`INSERT INTO email_verifications(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '24 hours')`, [u.id, sha256(token)]);
      await c.query(`INSERT INTO background_jobs(type,payload) VALUES ('send_email',$1)`, [JSON.stringify({ userId: u.id, to: email, subject: 'Verify your FINZO CLOUD email', text: `Verify: ${config.websiteUrl}/api/auth/verify?token=${token}` })]);
      await notify(u.id, 'registration', 'Welcome to FINZO CLOUD', 'Your account was created. Please verify your email.', { dedupeKey: `reg:${u.id}`, q: c });
      await c.query(`INSERT INTO background_jobs(type,payload) VALUES ('channel_post',$1)`, [JSON.stringify({ kind: 'signup', id: u.id })]);
      return u;
    });
  } catch (e) {
    if (e.code === '23505') throw new AppError('This email is already registered', 409);
    throw e;
  }
  return user;
}

async function verifyEmail(token) {
  const r = await db.query(`UPDATE email_verifications SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() AND purpose='verify_email' RETURNING user_id`, [sha256(token || '')]);
  if (!r.rowCount) throw new AppError('Invalid or expired link');
  await db.query('UPDATE users SET email_verified=true WHERE id=$1', [r.rows[0].user_id]);
}

async function login(email, password, ip) {
  const u = (await db.query('SELECT * FROM users WHERE lower(email)=lower($1)', [String(email || '')])).rows[0];
  const ok = u && await argon2.verify(u.password_hash, password || '').catch(() => false);
  if (!ok) { if (u) await db.query(`INSERT INTO user_activity_logs(user_id,action,ip) VALUES ($1,'login_failed',$2)`, [u.id, ip]); throw new AppError('Invalid email or password', 401); }
  if (u.status === 'banned' || u.status === 'suspended') throw new AppError(`Account ${u.status}`, 403);
  await db.query(`INSERT INTO user_activity_logs(user_id,action,ip) VALUES ($1,'login',$2)`, [u.id, ip]);
  return u;
}

async function createSession({ userId = null, adminId = null }, req, days = null) {
  if (days == null) days = Number(await db.getSetting('session_days', 7)) || 7;
  const token = randomToken(); const csrf = randomToken(16);
  await db.query(`INSERT INTO user_sessions(user_id,admin_id,token_hash,csrf_token,ip,user_agent,expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()+($7||' days')::interval)`,
    [userId, adminId, sha256(token), csrf, req.ip, (req.get('user-agent') || '').slice(0, 200), String(days)]);
  return { token, csrf };
}

async function forgotPassword(email) {
  const u = (await db.query('SELECT id,email FROM users WHERE lower(email)=lower($1)', [String(email || '')])).rows[0];
  if (!u) return; // do not reveal existence
  const token = randomToken();
  await db.query(`INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')`, [u.id, sha256(token)]);
  await db.query(`INSERT INTO background_jobs(type,payload) VALUES ('send_email',$1)`, [JSON.stringify({ userId: u.id, to: u.email, subject: 'Reset your FINZO CLOUD password', text: `Reset link: ${config.websiteUrl}/app#/reset?token=${token}` })]);
}

async function resetPassword(token, password, confirm) {
  if (password !== confirm) throw new AppError('Passwords do not match');
  validatePassword(password);
  const r = await db.query(`UPDATE password_reset_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING user_id`, [sha256(token || '')]);
  if (!r.rowCount) throw new AppError('Invalid or expired token');
  await db.query('UPDATE users SET password_hash=$2, updated_at=now() WHERE id=$1', [r.rows[0].user_id, await hash(password)]);
  await db.query('DELETE FROM user_sessions WHERE user_id=$1', [r.rows[0].user_id]); // log out everywhere
}

module.exports = { register, verifyEmail, login, createSession, forgotPassword, resetPassword, hash, EMAIL_RE };
