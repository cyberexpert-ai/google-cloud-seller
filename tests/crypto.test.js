'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { encrypt, decrypt, maskAccount, sha256 } = require('../backend/services/crypto');

const key = crypto.randomBytes(32);
test('encrypt/decrypt round trip, ciphertext differs each time', () => {
  const d = { accountNumber: '123456789012', ifsc: 'HDFC0001234' };
  const a = encrypt(d, key); const b = encrypt(d, key);
  assert.notStrictEqual(a, b);
  assert.deepStrictEqual(decrypt(a, key), d);
  assert.ok(!a.includes('123456789012'));
});
test('tampering is detected', () => {
  const c = Buffer.from(encrypt({ a: 1 }, key), 'base64'); c[c.length - 1] ^= 1;
  assert.throws(() => decrypt(c.toString('base64'), key));
});
test('account numbers are masked', () => { assert.strictEqual(maskAccount('123456789012'), '********9012'); });
test('sha256 is stable', () => { assert.strictEqual(sha256('a'), sha256('a')); });
