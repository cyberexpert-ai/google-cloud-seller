'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('denominations are cleaned, de-duplicated and sorted', () => {
  const s = require('../backend/services/giftStore');
  assert.deepStrictEqual(s.cleanDenoms('1,000, 500 ; 500 ₹2,000 abc -5 0'), [500, 1000, 2000]);
  assert.deepStrictEqual(s.cleanDenoms([2500, '1500', 'x']), [1500, 2500]);
  assert.deepStrictEqual(s.DEFAULT_DENOMS, [500, 1000, 2000, 5000, 10000, 20000, 25000, 50000]);
});
test('one picture per brand, shared by every variant; all catalogue images are 1200x400', () => {
  const s = require('../backend/services/giftStore'); const fs = require('fs'); const path = require('path');
  assert.strictEqual(s.imageUrl({ slug: 'ajio', image_ext: 'png' }), '/gift-card-images/ajio.png');
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'database', 'seed', 'gift_brands.json'), 'utf8'));
  assert.ok(cat.length >= 300, `catalogue ${cat.length}`);
  assert.strictEqual(new Set(cat.map((c) => c.slug)).size, cat.length);
  for (const c of cat) { assert.match(c.slug, /^[a-z0-9-]{2,40}$/); const f = path.join(__dirname, '..', 'gift-card-images', `${c.slug}.png`); assert.ok(fs.existsSync(f), `missing ${f}`); const z = s.imageSize(f); assert.deepStrictEqual(z, { w: 1200, h: 400 }, c.slug); }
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

test('every public page has a separate clean address (no .php) and old .php addresses map to it', () => {
  const u = require('../backend/services/siteUrls');
  assert.strictEqual(u.legalHref('privacy'), '/privacy-policy');
  assert.strictEqual(u.legalHref('terms'), '/terms-and-conditions');
  assert.strictEqual(u.legalHref('security'), '/security-policy'); // does not clash with /security
  assert.strictEqual(u.legalHref('gst-tax'), '/gst-tax');
  assert.strictEqual(u.legalSlug('privacy-policy'), 'privacy'); assert.strictEqual(u.legalSlug('gst-tax'), 'gst-tax');
  assert.strictEqual(u.mapPath('/pricing'), '/pricing'); assert.strictEqual(u.mapPath('/'), '/');
  assert.strictEqual(u.mapPath('/explore/selling'), '/explore-selling'); assert.strictEqual(u.mapPath('/blog/hello'), '/post-hello'); assert.strictEqual(u.mapPath('/p/my-page'), '/my-page');
  assert.strictEqual(u.mapPath('/app'), null);
  assert.strictEqual(u.stripPhp('/pricing.php'), '/pricing'); assert.strictEqual(u.stripPhp('/index.php'), '/'); assert.strictEqual(u.stripPhp('/privacy-policy'), '/privacy-policy');
  const out = u.phpify('<a href="/faq.php">x</a><a href="/legal/privacy#a">y</a><a href="/app#/login">z</a><a href="https://x.com/faq">w</a><a href="/">h</a>');
  assert.ok(!/\.php/.test(out), out);
  assert.strictEqual(out, '<a href="/faq">x</a><a href="/privacy-policy#a">y</a><a href="/app#/login">z</a><a href="https://x.com/faq">w</a><a href="/">h</a>');
});
