'use strict';
// Automatic website <-> Telegram linking. Telegram IDs only ever come from Telegram itself (bot updates or verified Mini App initData).
const db = require('../db');
const { sha256, randomToken } = require('./crypto');

/** Called by the Seller Bot for an unlinked Telegram user: returns a one-time token for the website sign-up/login link. */
async function createSignupToken(from) {
  const token = randomToken(16);
  await db.query(`INSERT INTO telegram_signup_tokens(token_hash,telegram_id,username,first_name,expires_at) VALUES ($1,$2,$3,$4,now()+interval '30 minutes')`,
    [sha256(token), from.id, from.username || null, from.first_name || null]);
  return token;
}

/** Links the logged-in website user to the Telegram account that created the token. Never throws for "already linked" cases. */
async function claim(userId, token) {
  if (!token || typeof token !== 'string' || token.length > 100) return { linked: false, reason: 'invalid' };
  const row = (await db.query(`UPDATE telegram_signup_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING telegram_id,username,first_name`, [sha256(token)])).rows[0];
  if (!row) return { linked: false, reason: 'expired' };
  try {
    await db.query('INSERT INTO telegram_accounts(user_id,telegram_id,username,first_name) VALUES ($1,$2,$3,$4)', [userId, row.telegram_id, row.username, row.first_name]);
    return { linked: true };
  } catch (e) {
    if (e.code === '23505') return { linked: false, reason: 'already_linked' };
    throw e;
  }
}

module.exports = { createSignupToken, claim };
