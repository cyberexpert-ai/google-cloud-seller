'use strict';
// Provider adapter + IFSC lookup tests against local HTTP servers (no external network).
process.env.ALLOW_PRIVATE_PROVIDER_HOSTS = 'true';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { encrypt } = require('../backend/services/crypto');
const providers = require('../backend/services/providers');
const gw = require('../backend/services/giftWithdrawals');
const ifsc = require('../backend/services/ifsc');

function server(handler) {
  return new Promise((resolve) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => resolve({ s, url: `http://127.0.0.1:${s.address().port}` })); });
}
const cfg = (url, extra = {}, key = 'SECRETKEY') => ({ enabled: true, base_url: url, encrypted_key: encrypt({ k: key }), config: { paths: { purchase: '/orders', test: '/ping' }, ...extra } });

test('provider: success returns parsed JSON and sends bearer auth', async () => {
  let seen;
  const { s, url } = await server((req, res) => { seen = req.headers; let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { seen.body = JSON.parse(b); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ codes: ['A1'] })); }); });
  const j = await providers.requestJson(cfg(url, { auth_type: 'bearer' }), 'purchase', { sku: 'x', quantity: 1, reference: 'REF1' }, { kind: 'giftcard' });
  s.close();
  assert.deepEqual(j.codes, ['A1']); assert.equal(seen.authorization, 'Bearer SECRETKEY'); assert.equal(seen.body.reference, 'REF1');
});
test('provider: custom header, basic and query auth', async () => {
  const seen = [];
  const { s, url } = await server((req, res) => { seen.push({ h: req.headers, u: req.url }); res.setHeader('content-type', 'application/json'); res.end('{}'); });
  await providers.requestJson(cfg(url, { auth_type: 'header', auth_header: 'X-Api-Key', auth_prefix: '' }), 'purchase', {});
  await providers.requestJson(cfg(url, { auth_type: 'basic' }, 'user:pw'), 'purchase', {});
  await providers.requestJson(cfg(url, { auth_type: 'query', query_param: 'k' }), 'purchase', {});
  s.close();
  assert.equal(seen[0].h['x-api-key'], 'SECRETKEY');
  assert.equal(seen[1].h.authorization, 'Basic ' + Buffer.from('user:pw').toString('base64'));
  assert.match(seen[2].u, /k=SECRETKEY/);
});
test('provider: HTTP 500 is a definite error with status', async () => {
  const { s, url } = await server((_q, res) => { res.statusCode = 500; res.end('boom'); });
  await assert.rejects(() => providers.requestJson(cfg(url), 'purchase', {}), (e) => e.httpStatus === 500 && e.outcome === 'error');
  s.close();
});
test('provider: non-JSON body is rejected', async () => {
  const { s, url } = await server((_q, res) => { res.end('<html>nope</html>'); });
  await assert.rejects(() => providers.requestJson(cfg(url), 'purchase', {}), /non-JSON/);
  s.close();
});
test('provider: timeout is reported as timeout (outcome unknown)', async () => {
  const { s, url } = await server(() => { /* never answers */ });
  const t = Date.now();
  await assert.rejects(() => providers.requestJson(cfg(url, { timeout_ms: 1000 }), 'purchase', {}), (e) => e.outcome === 'timeout');
  assert.ok(Date.now() - t < 4000); s.close();
});
test('provider: retries only when retry_safe is set', async () => {
  let n = 0; const { s, url } = await server((_q, res) => { n += 1; res.statusCode = 503; res.end('x'); });
  await assert.rejects(() => providers.requestJson(cfg(url, { retries: 2 }), 'purchase', {}));
  assert.equal(n, 1);
  n = 0; await assert.rejects(() => providers.requestJson(cfg(url, { retries: 2, retry_safe: true }), 'purchase', {}));
  assert.equal(n, 3); s.close();
});
test('provider: disabled or missing path is refused', async () => {
  await assert.rejects(() => providers.requestJson({ enabled: false, base_url: 'http://x', config: {} }, 'purchase', {}), /not enabled/);
  await assert.rejects(() => providers.requestJson(cfg('http://127.0.0.1:1', { paths: {} }), 'purchase', {}), /path/);
});
test('provider: SSRF guard blocks private hosts unless explicitly allowed', async () => {
  const old = process.env.ALLOW_PRIVATE_PROVIDER_HOSTS; process.env.ALLOW_PRIVATE_PROVIDER_HOSTS = 'false';
  await assert.rejects(() => providers.assertSafeUrl('https://127.0.0.1/x'), /not allowed/);
  await assert.rejects(() => providers.assertSafeUrl('http://example.com/x'), /https/);
  process.env.ALLOW_PRIVATE_PROVIDER_HOSTS = old;
});
test('provider: connection test reports reachable / rejected credentials / unreachable', async () => {
  let code = 200; const { s, url } = await server((_q, res) => { res.statusCode = code; res.end('{}'); });
  assert.equal((await providers.testConnection(cfg(url))).ok, true);
  code = 401; const r = await providers.testConnection(cfg(url)); assert.equal(r.ok, false); assert.equal(r.reachable, true); assert.match(r.message, /credentials/);
  s.close();
  const bad = await providers.testConnection(cfg('http://127.0.0.1:1')); assert.equal(bad.reachable, false);
  assert.ok(!JSON.stringify(r).includes('SECRETKEY'));
});
test('giftcard: parseItems validates count, codes and success flag', () => {
  const c = { config: { map: { codes: 'data.cards', ref: 'data.id', success: 'ok' } } };
  const good = gw.parseItems(c, { ok: true, data: { id: 'P9', cards: [{ code: 'C1', pin: '12' }, 'C2'] } }, 2);
  assert.deepEqual(good.items, [{ code: 'C1', pin: '12' }, { code: 'C2', pin: '' }]); assert.equal(good.ref, 'P9');
  assert.throws(() => gw.parseItems(c, { ok: false, data: { cards: ['A', 'B'] } }, 2), /confirm success/);
  assert.throws(() => gw.parseItems(c, { ok: true, data: { cards: ['A'] } }, 2), /expected/);
  assert.throws(() => gw.parseItems({ config: {} }, { codes: ['A', ''] }, 2), /invalid/);
});
test('giftcard: manual entry parsing and fee maths', () => {
  assert.deepEqual(gw.parseManual('AAA|11\nBBB'), [{ code: 'AAA', pin: '11' }, { code: 'BBB', pin: '' }]);
  assert.throws(() => gw.parseManual('  \n'), /Enter every/);
  assert.equal(gw.feeOf(500, { fee_flat: 5, fee_percent: 2 }), 15);
});
test('ifsc: valid, invalid format, not found, outage, timeout', async () => {
  const { s, url } = await server((req, res) => {
    if (req.url === '/SBIN0000001') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ BANK: 'State Bank of India', BRANCH: 'Kolkata Main', ADDRESS: 'A road', CITY: 'KOLKATA', DISTRICT: 'KOLKATA', STATE: 'WEST BENGAL', MICR: '700002001', IFSC: 'SBIN0000001' })); }
    if (req.url === '/HDFC0999999') { res.statusCode = 404; return res.end('Not Found'); }
    if (req.url === '/ICIC0000001') { res.statusCode = 500; return res.end('x'); }
    return undefined; // timeout for anything else
  });
  process.env.IFSC_API_BASE = url;
  const ok = await ifsc.lookup('sbin0000001'); assert.equal(ok.status, 'ok'); assert.equal(ok.bank, 'State Bank of India'); assert.equal(ok.state, 'WEST BENGAL'); assert.equal(ok.micr, '700002001');
  assert.equal((await ifsc.lookup('BAD')).status, 'invalid');
  assert.equal((await ifsc.lookup('HDFC0999999')).status, 'invalid');
  assert.equal((await ifsc.lookup('ICIC0000001')).status, 'unavailable');
  assert.equal((await ifsc.lookup('AXIS0000001', { timeoutMs: 500 })).status, 'unavailable');
  s.close(); delete process.env.IFSC_API_BASE;
  assert.equal((await ifsc.lookup('SBIN0000001', { timeoutMs: 800 })).status === 'ok', false); // nothing listening: must not invent details
});
test('provider: OAuth client credentials fetches a token once and sends it as Bearer', async () => {
  let tokenCalls = 0; let auth; let tokenBody;
  const { s, url } = await server((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/oauth/token') { tokenCalls += 1; tokenBody = JSON.parse(b); return res.end(JSON.stringify({ access_token: 'TOK123', expires_in: 3600 })); }
    auth = req.headers.authorization; return res.end('{"ok":true}'); }); });
  const c = cfg(url, { auth_type: 'oauth_client', oauth: { token_path: '/oauth/token', extra: { audience: 'https://x' } } }, 'cid:csecret');
  await providers.requestJson(c, 'purchase', {}); await providers.requestJson(c, 'purchase', {});
  s.close(); assert.equal(tokenCalls, 1); assert.equal(auth, 'Bearer TOK123');
  assert.equal(tokenBody.client_id, 'cid'); assert.equal(tokenBody.client_secret, 'csecret'); assert.equal(tokenBody.audience, 'https://x');
});
test('provider: template rendering keeps number types and rejects invalid JSON templates', () => {
  const out = providers.renderTemplate('{"a":"{{n|number}}","b":"x-{{r}}","c":[{"q":"{{n|number}}"}]}', { n: 5, r: 'R1' });
  assert.deepEqual(out, { a: 5, b: 'x-R1', c: [{ q: 5 }] });
  assert.throws(() => providers.sanitizeConfig({ body_template: '{bad' }), /valid JSON/);
});
