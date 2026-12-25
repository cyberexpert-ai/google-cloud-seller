'use strict';
// Turns a verified Firebase identity into a local user row (created on the first VERIFIED sign-in).
const db = require('../db');
const { verifyIdToken } = require('./firebase');
const referrals = require('./referrals');
const { notify } = require('./notify');
const { AppError } = require('./wallet');
const telegramLink = require('./telegramLink');

async function signInWithFirebase({ idToken, ref = null, tgToken = null, fullName = null }) {
  const f = await verifyIdToken(idToken);
  if (!f.email) throw new AppError('Your account has no email address', 400);
  if (!f.emailVerified) throw new AppError('Please verify your email first. Check your inbox for the verification link.', 403);

  let user = (await db.query('SELECT id,full_name,email,status,firebase_uid FROM users WHERE firebase_uid=$1', [f.uid])).rows[0];
  if (!user) { // existing website account with the same VERIFIED email: link it instead of creating a duplicate
    user = (await db.query('SELECT id,full_name,email,status,firebase_uid FROM users WHERE lower(email)=$1', [f.email])).rows[0];
    if (user && user.firebase_uid && user.firebase_uid !== f.uid) throw new AppError('This email is linked to a different sign-in', 409);
    if (user) await db.query(`UPDATE users SET firebase_uid=$2, email_verified=true, auth_provider=$3, updated_at=now() WHERE id=$1`, [user.id, f.uid, f.provider]);
  }
  let created = false;
  if (!user) {
    if ((await db.getSetting('registration_open', true)) === false) throw new AppError('Registration is closed', 403);
    const name = String(fullName || f.name || f.email.split('@')[0]).trim().slice(0, 80) || 'User';
    user = await db.tx(async (c) => {
      const u = (await c.query(`INSERT INTO users(full_name,email,password_hash,email_verified,firebase_uid,auth_provider) VALUES ($1,$2,NULL,true,$3,$4) RETURNING id,full_name,email,status`, [name, f.email, f.uid, f.provider])).rows[0];
      await c.query('INSERT INTO wallets(user_id) VALUES ($1)', [u.id]);
      await c.query('INSERT INTO notification_preferences(user_id) VALUES ($1)', [u.id]);
      await referrals.ensureCode(u.id, c);
      if (ref) await referrals.attach(u.id, String(ref).slice(0, 40), c);
      await notify(u.id, 'registration', 'Welcome to FINZO CLOUD', 'Your account is ready. Your email is verified.', { dedupeKey: `reg:${u.id}`, q: c });
      await c.query(`INSERT INTO background_jobs(type,payload) VALUES ('channel_post',$1)`, [JSON.stringify({ kind: 'signup', id: u.id })]);
      return u;
    });
    created = true;
  }
  if (user.status !== 'active') throw new AppError(`Account ${user.status}`, 403);
  let telegram = null;
  if (tgToken) telegram = await telegramLink.claim(user.id, tgToken).catch(() => null);
  return { user: { id: user.id, full_name: user.full_name, email: user.email }, created, telegram };
}

module.exports = { signInWithFirebase };
