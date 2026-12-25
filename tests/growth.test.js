'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { withdrawalCharges } = require('../backend/services/features');
const giveaways = require('../backend/services/giveaways');
const upi = require('../backend/services/upi');
const providers = require('../backend/services/providers');
const { renderBody } = require('../backend/services/legalPages');

test('withdrawal charges: platform + RBI + GST are deducted and add up', () => {
  const cfg = { platform_fee_flat: 5, platform_fee_percent: 1, rbi_fee_flat: 2, rbi_fee_percent: 0.5, giftcard_provider_fee_percent: 0 };
  const c = withdrawalCharges(1000, cfg, 18);
  assert.equal(c.platform, 15); assert.equal(c.rbi, 7); assert.equal(c.gst, 180); assert.equal(c.fee, 22); assert.equal(c.net, 798);
  const z = withdrawalCharges(1000, { platform_fee_flat: 0, platform_fee_percent: 0, rbi_fee_flat: 0, rbi_fee_percent: 0 }, 0);
  assert.equal(z.net, 1000);
});

test('UPI format checks', () => {
  assert.ok(upi.checkFormat('Ravi.K@OkAxis').ok);
  assert.equal(upi.checkFormat('Ravi.K@OkAxis').vpa, 'ravi.k@okaxis');
  assert.equal(upi.checkFormat('ravi@okaxis').known_handle, true);
  assert.equal(upi.checkFormat('ravi@weirdbank').known_handle, false);
  for (const bad of ['', 'ravi', 'ravi@', '@okaxis', 'a b@okaxis', 'ravi@ok', 'ravi@@okaxis', '<x>@okaxis']) assert.equal(upi.checkFormat(bad).ok, false, bad);
});

test('giveaway presets: more than 100 and well formed', () => {
  const p = giveaways.presets();
  assert.ok(p.length >= 100);
  for (const x of p) { assert.ok(['daily', 'weekly', 'monthly'].includes(x.period)); assert.ok(giveaways.CRITERIA[x.criteria]); assert.ok(x.target > 0); assert.ok(x.title); }
});

test('giveaway windows and name masking', () => {
  const w = giveaways.windowFor('weekly', new Date('2026-12-17T10:00:00Z'));
  assert.equal(w.starts_at.toISOString(), '2026-12-14T00:00:00.000Z'); assert.equal(w.ends_at.toISOString(), '2026-12-20T23:59:59.000Z');
  const d = giveaways.windowFor('daily', new Date('2026-12-17T10:00:00Z')); assert.equal(d.starts_at.toISOString(), '2026-12-17T00:00:00.000Z');
  const m = giveaways.windowFor('monthly', new Date('2026-12-17T10:00:00Z')); assert.equal(m.ends_at.toISOString(), '2026-12-31T23:59:59.000Z');
  assert.equal(giveaways.mask('Sita Devi Roy'), 'Sita R.'); assert.equal(giveaways.mask('Amit'), 'Amit'); assert.equal(giveaways.mask(''), 'User');
});

test('provider SSRF guard', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1']) assert.ok(providers.isPrivateIp(ip), ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.ok(!providers.isPrivateIp(ip), ip);
  await assert.rejects(providers.assertSafeUrl('http://example.com/x'), /https/);
  await assert.rejects(providers.assertSafeUrl('https://127.0.0.1/x'), /not allowed/);
  await assert.rejects(providers.assertSafeUrl('https://user:pw@example.com/x'), /credentials/);
  await assert.rejects(providers.assertSafeUrl('not a url'), /valid/);
});

test('path mapping helper', () => {
  assert.deepEqual(providers.getPath({ data: { codes: ['a'] } }, 'data.codes'), ['a']);
  assert.equal(providers.getPath({ a: 1 }, 'b.c'), undefined);
});

test('markdown-like body renders headings and escapes HTML', () => {
  const h = renderBody('## Heading\n\nText <img src=x onerror=1>', 'Acme');
  assert.ok(h.includes('<h2>Heading</h2>')); assert.ok(!h.includes('<img'));
});
