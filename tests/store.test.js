'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('denominations are cleaned, de-duplicated and sorted', () => {
  const s = require('../backend/services/giftStore');
  assert.deepStrictEqual(s.cleanDenoms('1,000, 500 ; 500 ₹2,000 abc -5 0'), [500, 1000, 2000]);
  assert.deepStrictEqual(s.cleanDenoms([2500, '1500', 'x']), [1500, 2500]);
  assert.strictEqual(s.DEFAULT_DENOMS.length, 14);
  assert.strictEqual(s.DEFAULT_DENOMS[0], 500); assert.strictEqual(s.DEFAULT_DENOMS[13], 50000);
});
test('picture path follows <folder>/<FOLDER>-<value>.<ext>', () => {
  const s = require('../backend/services/giftStore');
  assert.strictEqual(s.imageUrl({ slug: 'ajio', image_ext: 'png' }, 500), '/gift-card-images/ajio/AJIO-500.png');
  assert.strictEqual(s.imageUrl({ slug: 'google-play', image_ext: 'webp' }, 50000), '/gift-card-images/google-play/GOOGLE-PLAY-50000.webp');
});
test('section library holds more than 4000 sections over separate topic pages', () => {
  const l = require('../backend/services/sectionLibrary');
  assert.ok(l.total() >= 4000, `total ${l.total()}`);
  assert.strictEqual(l.TOPICS.length, 40);
  const all = l.TOPICS.flatMap((t) => l.sectionsFor(t));
  assert.strictEqual(all.length, l.total());
  assert.ok(all.every((x) => x.title && x.body));
  assert.strictEqual(new Set(l.TOPICS.map((t) => t.slug)).size, 40);
});
test('SEO templates: sanitising and rendering', () => {
  const t = require('../backend/services/seoTemplates');
  assert.ok(!/script|onerror|javascript:/i.test(t.sanitizeHtml('<h1 onclick="x()">Hi</h1><script>alert(1)</script><a href="javascript:alert(1)">x</a><img src=x onerror=alert(1)>')));
  const page = { title: 'A <b>title</b>', excerpt: 'Sub', body: '## Head\n\nText {{SITE}}', published_at: null, fields: { points: 'One: first\nTwo: second', faq: 'Is it free? | Yes.', cta_text: 'Go', cta_url: '/app#/register' } };
  const html = t.render(t.BUILTIN.find((x) => x[0] === 'landing')[3], page, 'Acme');
  assert.match(html, /A &lt;b&gt;title&lt;\/b&gt;/); assert.match(html, /Text Acme/); assert.match(html, /seo-faq/); assert.match(html, /href="\/app#\/register"/);
  assert.strictEqual(t.safeUrl('javascript:alert(1)'), ''); assert.strictEqual(t.safeUrl('http://x.com'), ''); assert.strictEqual(t.safeUrl('https://x.com/a'), 'https://x.com/a');
  assert.strictEqual(t.faqLd(page).mainEntity.length, 1);
  assert.strictEqual(t.BUILTIN.length, 10);
});

test('every public page gets a .php address and links are rewritten', () => {
  const u = require('../backend/services/siteUrls');
  assert.strictEqual(u.legalHref('privacy'), '/privacy-policy.php');
  assert.strictEqual(u.legalHref('terms'), '/terms-and-conditions.php');
  assert.strictEqual(u.legalHref('security'), '/security-policy.php'); // does not clash with /security.php
  assert.strictEqual(u.legalHref('gst-tax'), '/gst-tax.php');
  assert.strictEqual(u.legalSlug('privacy-policy'), 'privacy'); assert.strictEqual(u.legalSlug('gst-tax'), 'gst-tax');
  assert.strictEqual(u.mapPath('/pricing'), '/pricing.php'); assert.strictEqual(u.mapPath('/'), '/');
  assert.strictEqual(u.mapPath('/explore/selling'), '/explore-selling.php'); assert.strictEqual(u.mapPath('/blog/hello'), '/post-hello.php'); assert.strictEqual(u.mapPath('/p/my-page'), '/my-page.php');
  assert.strictEqual(u.mapPath('/app'), null);
  const out = u.phpify('<a href="/faq">x</a><a href="/legal/privacy#a">y</a><a href="/app#/login">z</a><a href="https://x.com/faq">w</a><a href="/">h</a>');
  assert.strictEqual(out, '<a href="/faq.php">x</a><a href="/privacy-policy.php#a">y</a><a href="/app#/login">z</a><a href="https://x.com/faq">w</a><a href="/">h</a>');
});
