'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { mixedId, ticketId, orderId, giftOrderId } = require('../backend/services/ids');
const { gstOf, round2 } = require('../backend/services/features');
const { apply, titleCase } = require('../backend/services/brand');
const { withdrawalMessage, signupMessage } = require('../backend/services/notifier');
const { renderBody, PAGES } = require('../backend/services/legalPages');

test('ids have the right length and mix letter cases and digits', () => {
  for (let i = 0; i < 200; i++) {
    const t = ticketId(); const o = orderId();
    assert.equal(t.length, 10); assert.equal(o.length, 16);
    for (const s of [t, o]) assert.ok(/[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && /^[A-Za-z0-9]+$/.test(s));
  }
  assert.ok(giftOrderId().startsWith('GC'));
  assert.notEqual(orderId(), orderId());
  assert.throws(() => mixedId(2));
});

test('GST maths', () => {
  assert.equal(gstOf(1000, 18), 180);
  assert.equal(gstOf(99.99, 18), 18);
  assert.equal(gstOf(100, 0), 0);
  assert.equal(gstOf(0, 18), 0);
  assert.equal(gstOf(-5, 18), 0);
  assert.equal(round2(1.005 + 1.005), 2.01);
});

test('brand name replacement', () => {
  assert.equal(apply('Welcome to FINZO CLOUD', 'Acme Pay'), 'Welcome to Acme Pay');
  assert.equal(apply('Welcome to Finzo Cloud', 'Acme Pay'), 'Welcome to Acme Pay');
  assert.equal(apply('FINZO CLOUD', 'FINZO CLOUD'), 'FINZO CLOUD');
  assert.equal(apply(null, 'X'), null);
  assert.equal(titleCase('ACME PAY'), 'Acme Pay');
});

test('withdrawal announcement follows the required format and escapes HTML', () => {
  const m = withdrawalMessage({ orderId: 'aB3dE5fG7hJ9kL1m', name: '<b>Ravi</b>', amount: 1500, method: 'upi', date: new Date('2026-12-20T10:00:00Z'), team: 'Acme Team' });
  assert.ok(m.includes('New Successful Withdrawal'));
  assert.ok(m.includes('<b>Order ID:</b> <b>aB3dE5fG7hJ9kL1m</b>'));
  assert.ok(m.includes('&lt;b&gt;Ravi'));
  assert.ok(m.includes('UPI'));
  assert.ok(/Best regards,\n<b>Acme Team<\/b>$/.test(m));
  assert.ok(!/screenshot|proof/i.test(m));
  assert.ok(withdrawalMessage({ orderId: 'x', name: 'n', amount: 1, method: 'bank', date: new Date(), team: 't' }).includes('Bank'));
  assert.ok(signupMessage({ name: 'A', email: 'a@b.c', provider: 'google', at: new Date(), site: 'S' }).includes('a@b.c'));
});

test('legal pages: at least 20 templates, text rendering is escaped', () => {
  assert.ok(PAGES.length >= 20);
  assert.equal(new Set(PAGES.map((p) => p.slug)).size, PAGES.length);
  const h = renderBody('## Title\n\nHello {{SITE}} <script>\n\n- a\n- b', 'Acme');
  assert.ok(h.includes('<h2>Title</h2>') && h.includes('Hello Acme &lt;script&gt;') && h.includes('<li>b</li>'));
  assert.ok(!h.includes('<script>'));
});

test('at least 50 unique legal page templates', () => {
  const { PAGES } = require('../backend/services/legalPages');
  const slugs = PAGES.map(p => p.slug);
  assert.ok(slugs.length >= 50, 'got ' + slugs.length);
  assert.equal(new Set(slugs).size, slugs.length);
});
