'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { computePrice } = require('../backend/services/pricing');

const rules = [
  { id: 'a', category_code: 'cloud_edu', base_price: 50, min_age_days: 0, max_age_days: null, age_bonus: 0, active: true },
  { id: 'b', category_code: 'cloud_setup', base_price: 80, min_age_days: 30, max_age_days: null, age_bonus: 10, active: true, eligibility_notes: 'Must be authorised' },
  { id: 'c', category_code: 'old', base_price: 10, min_age_days: 0, max_age_days: 10, age_bonus: 0, active: false },
  { id: 'd', category_code: 'promo', base_price: 100, promo_price: 120, promo_starts_at: '2026-12-01', promo_ends_at: '2026-12-31', min_age_days: 0, age_bonus: 0, active: true },
  { id: 'e', category_code: 'expired', base_price: 10, min_age_days: 0, age_bonus: 0, active: true, active_until: '2026-01-01' },
  { id: 'f', category_code: 'future', base_price: 10, min_age_days: 0, age_bonus: 0, active: true, active_from: '2027-01-01' },
];
const now = new Date('2026-12-18T00:00:00Z');

test('same category + conditions give identical price', () => {
  assert.strictEqual(computePrice(rules, 'cloud_edu', null, now).price, 50);
  assert.strictEqual(computePrice(rules, 'cloud_edu', '2026-01-01', now).price, computePrice(rules, 'cloud_edu', '2026-01-01', now).price);
});
test('age rule: too new is not eligible', () => {
  assert.strictEqual(computePrice(rules, 'cloud_setup', '2026-12-10', now).eligible, false);
});
test('age bonus applied, snapshot and eligibility rules stored', () => {
  const r = computePrice(rules, 'cloud_setup', '2026-01-01', now);
  assert.strictEqual(r.price, 90);
  assert.strictEqual(r.snapshot.base_price, 80);
  assert.ok(r.snapshot.eligibility_rules.includes('Must be authorised'));
});
test('promotional pricing applies only inside its window', () => {
  assert.strictEqual(computePrice(rules, 'promo', null, now).price, 120);
  assert.strictEqual(computePrice(rules, 'promo', null, now).snapshot.promo_applied, true);
  assert.strictEqual(computePrice(rules, 'promo', null, new Date('2027-02-01T00:00:00Z')).price, 100);
});
test('activation and expiration windows are enforced', () => {
  assert.strictEqual(computePrice(rules, 'expired', null, now).eligible, false);
  assert.strictEqual(computePrice(rules, 'future', null, now).eligible, false);
});
test('unknown / inactive / future / invalid date rejected', () => {
  assert.strictEqual(computePrice(rules, 'nope', null, now).eligible, false);
  assert.strictEqual(computePrice(rules, 'old', null, now).eligible, false);
  assert.strictEqual(computePrice(rules, 'cloud_edu', '2027-01-01', now).eligible, false);
  assert.strictEqual(computePrice(rules, 'cloud_edu', 'garbage', now).eligible, false);
});
