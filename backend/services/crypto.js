const crypto = require('crypto');
const cfg = require('../../config');

const key = () => crypto.createHash('sha256').update(String(cfg.encryptionKey || 'dev-only-insecure-key')).digest();

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
function decrypt(s) {
  const [iv, tag, enc] = s.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
const maskAccount = (s) => '••••' + String(s).slice(-4);
const maskUpi = (s) => String(s).replace(/^(.{2}).*(@.*)$/, '$1•••$2');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const token = (n = 32) => crypto.randomBytes(n).toString('base64url');

module.exports = { encrypt, decrypt, maskAccount, maskUpi, sha256, token };
