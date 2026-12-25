'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { verifyInitData, signInitData } = require('../backend/services/telegramAuth');

const TOKEN = '123456:TEST_TOKEN_NOT_REAL';
const now = Date.now();
const fields = (over = {}) => ({ auth_date: String(Math.floor(now / 1000)), query_id: 'AAA', user: JSON.stringify({ id: 42, first_name: 'T' }), ...over });

test('valid initData returns the verified user', () => {
  assert.strictEqual(verifyInitData(signInitData(fields(), TOKEN), TOKEN, 86400, now).id, 42);
});
test('tampered user id is rejected (client-provided IDs are never trusted)', () => {
  const p = new URLSearchParams(signInitData(fields(), TOKEN)); p.set('user', JSON.stringify({ id: 999 }));
  assert.throws(() => verifyInitData(p.toString(), TOKEN, 86400, now), /bad_signature/);
});
test('wrong bot token rejected', () => {
  assert.throws(() => verifyInitData(signInitData(fields(), TOKEN), 'other:token', 86400, now), /bad_signature/);
});
test('expired initData rejected', () => {
  const old = signInitData(fields({ auth_date: String(Math.floor(now / 1000) - 999999) }), TOKEN);
  assert.throws(() => verifyInitData(old, TOKEN, 86400, now), /expired/);
});
test('missing hash rejected', () => { assert.throws(() => verifyInitData('auth_date=1', TOKEN), /missing_hash/); });
