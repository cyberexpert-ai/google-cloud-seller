'use strict';
const crypto = require('crypto');

/**
 * Verifies Telegram WebApp initData per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 * Returns the parsed user or throws.
 */
function verifyInitData(initData, botToken, maxAgeSeconds = 86400, now = Date.now()) {
  if (!initData || !botToken) throw new Error('missing_init_data');
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) throw new Error('missing_hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  const a = Buffer.from(calc, 'hex'); const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('bad_signature');
  const authDate = parseInt(params.get('auth_date') || '0', 10);
  if (!authDate || now / 1000 - authDate > maxAgeSeconds) throw new Error('expired');
  const user = JSON.parse(params.get('user') || 'null');
  if (!user || !user.id) throw new Error('no_user');
  return user;
}

function signInitData(fields, botToken) { // test helper
  const params = new URLSearchParams(fields);
  const dcs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(dcs).digest('hex'));
  return params.toString();
}

module.exports = { verifyInitData, signInitData };
