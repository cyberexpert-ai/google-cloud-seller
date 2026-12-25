'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseRows, validateRows, parseCsvLine, TEMPLATE, errorReportCsv, fingerprint } = require('../backend/services/bulk');

const rules = [{ id: 'a', category_code: 'cloud_edu', base_price: 50, min_age_days: 0, max_age_days: null, age_bonus: 0, active: true }];
const now = new Date('2026-12-18T00:00:00Z');
const csv = (...l) => ['category_code,email,first_name,surname,service_date,description', ...l].join('\n');

test('csv line parser handles quotes and commas', () => {
  assert.deepStrictEqual(parseCsvLine('a,"b,c",d'), ['a', 'b,c', 'd']);
});
test('downloadable template parses and validates cleanly', () => {
  const r = validateRows(parseRows(TEMPLATE), rules, new Set(), now);
  assert.strictEqual(r.summary.valid, 1);
});
test('flags bad email, bad name, bad category, bad date and duplicates', () => {
  const rows = parseRows(csv(
    'cloud_edu,a@x.com,Jane,Doe,2026-01-01,d',
    'cloud_edu,A@X.com,Jane,Doe,2026-01-01,d',
    'cloud_edu,not-an-email,Jane,Doe,,',
    'cloud_edu,b@x.com,,Doe,,',
    'cloud_edu,c@x.com,Jane,12345,,',
    'nope,d@x.com,Jane,Doe,,',
    'cloud_edu,e@x.com,Jane,Doe,01/02/2026,'));
  const r = validateRows(rows, rules, new Set(), now);
  assert.strictEqual(r.summary.total, 7);
  assert.strictEqual(r.summary.valid, 1);
  const errs = r.invalid.map((x) => x.errors.join());
  assert.ok(errs.some((e) => e === 'duplicate'));
  assert.ok(errs.some((e) => /invalid email/.test(e)));
  assert.ok(errs.some((e) => /invalid first name/.test(e)));
  assert.ok(errs.some((e) => /invalid surname/.test(e)));
  assert.ok(errs.some((e) => /Unknown/.test(e)));
  assert.ok(errs.some((e) => /date must be/.test(e)));
});
test('existing fingerprints (other active listings) are detected as duplicates', () => {
  const fp = fingerprint({ category_code: 'cloud_edu', email: 'a@x.com' });
  assert.strictEqual(validateRows(parseRows(csv('cloud_edu,a@x.com,Jane,Doe,,')), rules, new Set([fp]), now).summary.valid, 0);
});
test('pipe-separated structured text is supported', () => {
  assert.strictEqual(parseRows('cloud_edu|a@x.com|Jane|Doe|2026-01-01|desc').length, 1);
});
test('error report CSV lists every invalid row with reasons', () => {
  const r = validateRows(parseRows(csv('cloud_edu,bad,Jane,Doe,,')), rules, new Set(), now);
  assert.match(errorReportCsv(r.invalid), /invalid email/);
});
test('no credential columns exist in the bulk format', () => {
  assert.deepStrictEqual(Object.keys(parseRows(csv('cloud_edu,a@x.com,Jane,Doe,,'))[0]).sort(), ['category_code', 'description', 'email', 'first_name', 'row', 'service_date', 'surname']);
});
