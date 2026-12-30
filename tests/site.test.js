'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'frontend', 'pages');
const ROUTES = ['/', '/how-it-works', '/pricing', '/features', '/telegram', '/telegram-bots', '/security', '/faq', '/contact', '/blog', '/winners', '/legal', '/explore', '/app', '/superadmin', '/team', '/about', '/help-center', '/gift-cards', '/glossary', '/safety-tips', '/changelog', '/live-chat', '/status', '/site-map', '/leadership', '/careers', '/press', '/our-mission', '/our-vision', '/company-history', '/company-achievements', '/privacy-policy', '/terms-and-conditions', '/refund-and-cancellation-policy', '/disclaimer'];
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));

test('every marketing page has the centered nav (How it works, Pricing, Features), logo, Login and Register', () => {
  assert.ok(files.length >= 8);
  for (const f of files) {
    const h = fs.readFileSync(path.join(dir, f), 'utf8');
    const nav = h.slice(h.indexOf('<nav class="nav-links"'), h.indexOf('</nav>'));
    const order = ['How it works', 'Pricing', 'Features'].map((t) => nav.indexOf(`>${t}<`));
    assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2], `${f}: nav order`);
    assert.ok(h.includes('class="brand"'), `${f}: logo`);
    assert.ok(/href="\/app#\/login"/.test(h) && /href="\/app#\/register"/.test(h), `${f}: login/register`);
    assert.ok(!/Sell with a screenshot\. Get an instant price/.test(h), `${f}: removed promo text`);
  }
});
test('no old single-page anchors remain and internal links point at real routes', () => {
  for (const f of files) {
    const h = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of h.matchAll(/href="([^"#?][^"]*)"/g)) {
      const u = m[1]; if (/^(https?:|mailto:|tel:|\/assets|\/css|\/js|\/legal\/|\{\{)/.test(u)) continue;
      assert.ok(ROUTES.includes(u.split('#')[0]) || u.startsWith('/app'), `${f}: unknown link ${u}`);
    }
    assert.ok(!/href="#(how|features|pricing|giftcards|bots|security|faq|support|contact|wallet|demo|join|legal)"/.test(h), `${f}: leftover anchor`);
    assert.ok(!/<!--\s*27\. cookie/.test(h) && !h.includes('id="cookie"'), `${f}: static cookie div`);
    assert.ok(h.includes('/js/cookie-consent.js'), `${f}: cookie script`);
  }
});
test('each page has exactly one h1', () => {
  for (const f of files) assert.equal((fs.readFileSync(path.join(dir, f), 'utf8').match(/<h1[ >]/g) || []).length, 1, f);
});
test('presets: 25 providers, only documented details pre-filled, no credentials', () => {
  const { PRESETS } = require('../backend/services/giftProviderPresets');
  assert.equal(PRESETS.length, 25); assert.equal(new Set(PRESETS.map((p) => p.id)).size, 25);
  for (const p of PRESETS) { assert.match(p.website, /^https:\/\//); assert.ok(!/(secret|token|password)\s*[:=]/i.test(JSON.stringify(p.config || {}))); }
  assert.deepEqual(PRESETS.filter((p) => p.status === 'partial').map((p) => p.id).sort(), ['giftpe', 'hubble']);
});
