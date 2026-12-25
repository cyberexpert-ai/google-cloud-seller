'use strict';
const crypto = require('crypto');
const config = require('../../config');

function key() {
  const k = config.dataEncryptionKey;
  if (!/^[0-9a-fA-F]{64}$/.test(k)) throw new Error('DATA_ENCRYPTION_KEY must be 64 hex chars (openssl rand -hex 32)');
  return Buffer.from(k, 'hex');
}
function encrypt(obj, k = key()) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function decrypt(b64, k = key()) {
  const buf = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', k, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
}
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const randomToken = (n = 32) => crypto.randomBytes(n).toString('hex');
function maskAccount(n) { const s = String(n); return s.length <= 4 ? '****' : '*'.repeat(s.length - 4) + s.slice(-4); }

module.exports = { encrypt, decrypt, sha256, randomToken, maskAccount };
