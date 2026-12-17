const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
process.env.ENCRYPTION_KEY = 'unit-test-key';
const v = require('../backend/validators');
const pricing = require('../backend/services/pricing');
const { encrypt, decrypt } = require('../backend/services/crypto');
const { verifyWidget } = require('../backend/services/auth');
const { sniff } = require('../backend/services/attachments');
const { toCsv } = require('../backend/services/util');
const listings = require('../backend/services/listings');

test('secrets are detected', () => {
  for (const s of ['my password is abc', 'OTP 123456', '2FA key', 'recovery code', '-----BEGIN PRIVATE KEY-----', 'api key: x']) assert.ok(v.containsSecret(s), s);
  assert.ok(!v.containsSecret('New BigQuery project with a dataset'));
});
test('date parsing and age', () => {
  assert.ok(v.parseDate('2026-01-31'));
  assert.ok(v.parseDate('31-01-2026'));
  assert.equal(v.parseDate('2026-02-31'), null);
  assert.equal(v.parseDate('garbage'), null);
  const now = new Date(Date.UTC(2026, 0, 10, 23, 0));
  assert.equal(v.ageInDays(v.parseDate('2026-01-07'), now), 3);
  assert.equal(v.ageInDays(v.parseDate('2026-01-10'), now), 0);
});
test('pricing picks the right tier', () => {
  const rules = [
    { category: 'BigQuery', base_price: 100, min_age_days: 0, max_age_days: 1, reduction_percent: 0, bonus: 5, active: true },
    { category: 'BigQuery', base_price: 100, min_age_days: 2, max_age_days: 5, reduction_percent: 20, bonus: 0, active: true },
  ];
  assert.equal(pricing.amountFor(pricing.pick(rules, 'bigquery', 0)), 105);
  assert.equal(pricing.amountFor(pricing.pick(rules, 'BigQuery', 3)), 80);
  assert.equal(pricing.pick(rules, 'BigQuery', 9), undefined);
});
test('payout details encryption round trip', () => {
  const c = encrypt('123456789012');
  assert.notEqual(c, '123456789012');
  assert.equal(decrypt(c), '123456789012');
  assert.throws(() => decrypt(c.replace(/.$/, 'A') + 'x'));
});
test('telegram widget verification', () => {
  const token = '123:ABC';
  const data = { id: 42, first_name: 'A', auth_date: Math.floor(Date.now() / 1000) };
  const str = Object.keys(data).sort().map((k) => `${k}=${data[k]}`).join('\n');
  const hash = crypto.createHmac('sha256', crypto.createHash('sha256').update(token).digest()).update(str).digest('hex');
  assert.ok(verifyWidget({ ...data, hash }, token));
  assert.ok(!verifyWidget({ ...data, id: 43, hash }, token));
  assert.ok(!verifyWidget({ ...data, hash }, token, Date.now() + 2 * 86400000));
});
test('upload type is decided by bytes', () => {
  assert.equal(sniff(Buffer.from('89504e470d0a1a0a0000000000000000', 'hex')).mime, 'image/png');
  assert.equal(sniff(Buffer.from('ffd8ffe000104a46', 'hex')).mime, 'image/jpeg');
  assert.equal(sniff(Buffer.from('<?php echo 1; ?> ........')), null);
});
test('csv export neutralises formulas', () => {
  assert.ok(toCsv([{ a: '=HYPERLINK("x")' }], ['a']).includes("'=HYPERLINK"));
});
test('bulk parser', () => {
  const rows = listings.parseBulk('Project Name, Service Type, Creation Date, Description\nproj-one, BigQuery, 2026-01-01, "a, b long description"', 10);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].description, 'a, b long description');
  assert.throws(() => listings.parseBulk('a,b,c,d\n'.repeat(11), 10));
});
