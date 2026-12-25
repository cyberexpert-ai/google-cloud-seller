'use strict';
// Gift card withdrawal money flow against a REAL PostgreSQL database (schema applied). Runs only when GIFTWD_DB_TEST=1.
// Needs DATABASE_URL (a throwaway database!), DATA_ENCRYPTION_KEY and ALLOW_PRIVATE_PROVIDER_HOSTS=true for the local fake provider.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const RUN = process.env.GIFTWD_DB_TEST === '1';
const T = (name, fn) => test(name, { skip: !RUN && 'set GIFTWD_DB_TEST=1 with a throwaway DATABASE_URL' }, fn);

let db; let gw; let providers; let userId; let prov; let provServer; let mode = 'ok';
const wal = async () => (await db.query('SELECT available,hold,withdrawn FROM wallets WHERE user_id=$1', [userId])).rows[0];
const num = (x) => Number(x);
async function product(price, extra = {}) {
  return (await db.query('INSERT INTO gift_cards(brand,name,price,stock,provider_id,for_withdrawal) VALUES ($1,$2,$3,$4,$5,true) RETURNING *', ['Amazon', `Amazon ${price}`, price, extra.stock ?? null, extra.provider_id || null])).rows[0];
}
async function fund(v) { await db.query('UPDATE wallets SET available=$2, hold=0, withdrawn=0 WHERE user_id=$1', [userId, v]); }

if (RUN) {
  test.before(async () => {
    process.env.ALLOW_PRIVATE_PROVIDER_HOSTS = 'true';
    db = require('../backend/db'); gw = require('../backend/services/giftWithdrawals'); providers = require('../backend/services/providers');
    userId = (await db.query(`INSERT INTO users(full_name,email,password_hash) VALUES ('GW Test',$1,'x') RETURNING id`, [`gw${Date.now()}@example.com`])).rows[0].id;
    await db.query('INSERT INTO wallets(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
    provServer = await new Promise((resolve) => { const s = http.createServer((req, res) => {
      if (mode === 'timeout') return undefined;
      if (mode === 'fail') { res.statusCode = 502; return res.end('bad gateway'); }
      let b = ''; req.on('data', (d) => { b += d; }); return req.on('end', () => { const q = JSON.parse(b); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ reference: 'PR-' + q.reference, codes: Array.from({ length: q.quantity }, (_x, i) => ({ code: `CODE${i}`, pin: '9999' })) })); }); });
      s.listen(0, '127.0.0.1', () => resolve(s)); });
    prov = await providers.gcSave(null, { name: 'Local test provider', base_url: `http://127.0.0.1:${provServer.address().port}`, api_key: 'k', enabled: true, config: { paths: { purchase: '/buy' }, timeout_ms: 1000 } });
  });
  test.after(async () => { provServer.close(); await db.pool.end(); });
}

T('settings: min/max validation from admin settings', async () => {
  await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'manual', fee_flat: 5, fee_percent: 0 });
  await assert.rejects(() => gw.saveSettings({ enabled: true, min: 500, max: 100 }), /Maximum/);
  assert.equal((await gw.getSettings()).max, 1000);
});
T('request with sufficient balance reserves exactly value+fee', async () => {
  await fund(2000); const p = await product(500);
  const r = await gw.request(userId, p.id, 1, 'idem-1');
  assert.equal(r.status, 'pending'); assert.equal(r.total, 505);
  const w = await wal(); assert.equal(num(w.available), 1495); assert.equal(num(w.hold), 505);
});
T('duplicate submit with the same idempotency key does not deduct twice', async () => {
  await fund(2000); const p = await product(300);
  const a = await gw.request(userId, p.id, 1, 'idem-dup'); const b = await gw.request(userId, p.id, 1, 'idem-dup');
  assert.equal(a.id, b.id); const w = await wal(); assert.equal(num(w.available), 2000 - 305); assert.equal(num(w.hold), 305);
});
T('insufficient balance is refused and nothing moves', async () => {
  await fund(100); const p = await product(400);
  await assert.rejects(() => gw.request(userId, p.id, 1, 'idem-low'), /Insufficient/);
  assert.equal(num((await wal()).available), 100);
});
T('below minimum and above maximum are refused on the backend', async () => {
  await fund(5000); const lo = await product(50); const hi = await product(2000);
  await assert.rejects(() => gw.request(userId, lo.id, 1, 'k-lo'), /Minimum/);
  await assert.rejects(() => gw.request(userId, hi.id, 1, 'k-hi'), /Maximum/);
  assert.equal(num((await wal()).available), 5000);
});
T('admin changing limits takes effect immediately', async () => {
  await fund(5000); const p = await product(1500);
  await assert.rejects(() => gw.request(userId, p.id, 1, 'k-1500'), /Maximum/);
  await gw.saveSettings({ enabled: true, min: 100, max: 2000, mode: 'manual', fee_flat: 5, fee_percent: 0 });
  const r = await gw.request(userId, p.id, 1, 'k-1500b'); assert.equal(r.status, 'pending');
  await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'manual', fee_flat: 5, fee_percent: 0 });
});
T('disabled feature refuses requests', async () => {
  await fund(2000); const p = await product(200);
  await gw.saveSettings({ enabled: false, min: 100, max: 1000, mode: 'manual', fee_flat: 5, fee_percent: 0 });
  await assert.rejects(() => gw.request(userId, p.id, 1, 'k-off'), /disabled/);
  await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'manual', fee_flat: 5, fee_percent: 0 });
});
T('reject refunds the reserved balance exactly once and restores stock', async () => {
  await fund(1000); const p = await product(200, { stock: 3 });
  const r = await gw.request(userId, p.id, 2, 'k-rej');
  assert.equal((await db.query('SELECT stock FROM gift_cards WHERE id=$1', [p.id])).rows[0].stock, 1);
  await gw.adminAction(r.id, 'reject', { adminId: null, reason: 'Not eligible' });
  let w = await wal(); assert.equal(num(w.available), 1000); assert.equal(num(w.hold), 0);
  await assert.rejects(() => gw.adminAction(r.id, 'reject', { adminId: null, reason: 'again' }), /already rejected/);
  await assert.rejects(() => gw.adminAction(r.id, 'refund', { adminId: null, reason: 'again' }), /already rejected/);
  w = await wal(); assert.equal(num(w.available), 1000);
  assert.equal((await db.query('SELECT stock FROM gift_cards WHERE id=$1', [p.id])).rows[0].stock, 3);
  assert.equal((await db.query(`SELECT count(*)::int n FROM transactions WHERE type='giftwd_release' AND reference=$1`, [r.code])).rows[0].n, 1);
});
T('rejection needs a reason', async () => {
  await fund(1000); const p = await product(200); const r = await gw.request(userId, p.id, 1, 'k-noreason');
  await assert.rejects(() => gw.adminAction(r.id, 'reject', { adminId: null, reason: '' }), /reason/);
});
T('manual completion stores encrypted codes, pays out once, user can read them, admin list hides them', async () => {
  await fund(1000); const p = await product(250); const r = await gw.request(userId, p.id, 1, 'k-man');
  await gw.adminAction(r.id, 'processing', { adminId: null });
  await gw.adminAction(r.id, 'complete', { adminId: null, codes: 'ABCD-1234|5678' });
  const w = await wal(); assert.equal(num(w.hold), 0); assert.equal(num(w.withdrawn), 255); assert.equal(num(w.available), 745);
  const mine = (await gw.listForUser(userId)).find((x) => x.id === r.id); assert.equal(mine.status, 'completed'); assert.deepEqual(mine.items, [{ code: 'ABCD-1234', pin: '5678' }]);
  const raw = (await db.query('SELECT codes_encrypted FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0].codes_encrypted; assert.ok(!raw.includes('ABCD-1234'));
  const adm = (await gw.listForAdmin('completed')).find((x) => x.id === r.id); assert.ok(!JSON.stringify(adm).includes('ABCD-1234'));
  await assert.rejects(() => gw.adminAction(r.id, 'complete', { adminId: null, codes: 'X' }), /already completed/);
  await assert.rejects(() => gw.adminAction(r.id, 'reject', { adminId: null, reason: 'late' }), /already completed/);
  assert.equal(num((await wal()).withdrawn), 255);
});
T('wrong number of codes does not complete', async () => {
  await fund(1000); const p = await product(150); const r = await gw.request(userId, p.id, 2, 'k-cnt');
  await assert.rejects(() => gw.adminAction(r.id, 'complete', { adminId: null, codes: 'ONLY-ONE' }), /Expected 2/);
  assert.equal((await db.query('SELECT status FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0].status, 'pending');
});
T('automatic mode: provider success completes with provider reference', async () => {
  await fund(1000); mode = 'ok'; const p = await product(200, { provider_id: prov.id });
  await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'automatic', fee_flat: 0, fee_percent: 0 });
  const r = await gw.request(userId, p.id, 2, 'k-auto');
  const row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0];
  assert.equal(row.status, 'completed'); assert.equal(row.provider_ref, 'PR-' + row.withdrawal_code); assert.equal(row.provider_state, 'ok');
  assert.equal(num((await wal()).withdrawn), 400);
  assert.equal((await db.query(`SELECT count(*)::int n FROM provider_transactions WHERE reference=$1 AND outcome='ok'`, [row.withdrawal_code])).rows[0].n, 1);
});
T('automatic mode: provider failure never completes; admin can retry then it completes once', async () => {
  await fund(1000); mode = 'fail'; const p = await product(200, { provider_id: prov.id });
  const r = await gw.request(userId, p.id, 1, 'k-fail');
  let row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0];
  assert.equal(row.status, 'pending'); assert.equal(row.provider_state, 'failed'); assert.match(row.error, /502/);
  assert.equal(num((await wal()).hold), 200);
  mode = 'ok'; await gw.adminAction(r.id, 'provider', { adminId: null });
  row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0]; assert.equal(row.status, 'completed'); assert.equal(row.attempts, 2);
  await assert.rejects(() => gw.adminAction(r.id, 'provider', { adminId: null }), /cannot be sent/);
  assert.equal(num((await wal()).withdrawn), 200);
});
T('automatic mode: provider timeout leaves request processing/unknown, balance stays reserved, admin can refund', async () => {
  await fund(1000); mode = 'timeout'; const p = await product(200, { provider_id: prov.id });
  const r = await gw.request(userId, p.id, 1, 'k-to');
  let row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0];
  assert.equal(row.status, 'processing'); assert.equal(row.provider_state, 'unknown'); assert.equal(num((await wal()).hold), 200);
  await gw.adminAction(r.id, 'refund', { adminId: null, reason: 'Provider did not respond' });
  row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0]; assert.equal(row.status, 'refunded');
  const w = await wal(); assert.equal(num(w.available), 1000); assert.equal(num(w.hold), 0);
  mode = 'ok';
});
T('wallet never goes negative: parallel requests cannot overspend', async () => {
  await fund(450); await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'manual', fee_flat: 0, fee_percent: 0 });
  const p = await product(200);
  const res = await Promise.allSettled([1, 2, 3, 4].map((i) => gw.request(userId, p.id, 1, `k-par-${i}`)));
  const okN = res.filter((r) => r.status === 'fulfilled').length; assert.ok(okN <= 2, `only 2 requests fit in 450, got ${okN}`);
  const w = await wal(); assert.ok(num(w.available) >= 0 && num(w.available) + num(w.hold) === 450);
});

// ---- release 1.5: Hubble-style provider (template body, status mapping, async processing + polling, new reference after terminal failure) ----
let hubServer; let hubProv; const hubSeen = []; let hubMode = 'success'; let hubPolls = 0;
const HUB_CFG = { auth_type: 'bearer', paths: { purchase: '/v1/partners/orders', status: '/v1/partners/orders/by-reference/{reference}' },
  body_template: '{"productId":"{{sku}}","referenceId":"{{reference}}","amount":"{{amount|number}}","denominationDetails":[{"denomination":"{{unit_value|number}}","quantity":"{{quantity|number}}"}]}',
  extra_headers: { 'X-REQUEST-ID': '{{request_id}}' }, map: { status: 'status', codes: 'vouchers', code_field: 'cardNumber', pin_field: 'cardPin', ref: 'id' },
  status: { success: 'SUCCESS', pending: 'PROCESSING', failed: 'FAILED,CANCELLED,REVERSED' }, timeout_ms: 1500 };
async function hubStart() {
  hubServer = await new Promise((resolve) => { const s = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST') { const j = JSON.parse(b); hubSeen.push({ h: req.headers, j }); res.statusCode = 201;
        if (hubMode === 'processing') return res.end(JSON.stringify({ id: 'H1', referenceId: j.referenceId, status: 'PROCESSING', vouchers: [] }));
        if (hubMode === 'failed') return res.end(JSON.stringify({ id: 'H2', referenceId: j.referenceId, status: 'FAILED', failureReason: 'stock', vouchers: [] }));
        return res.end(JSON.stringify({ id: 'H3', referenceId: j.referenceId, status: 'SUCCESS', vouchers: [{ cardNumber: 'GC-111', cardPin: '2222', amount: j.amount }] })); }
      hubPolls += 1; return res.end(JSON.stringify({ id: 'H1', status: hubPolls < 2 ? 'PROCESSING' : 'SUCCESS', vouchers: hubPolls < 2 ? [] : [{ cardNumber: 'GC-999', cardPin: '8888' }] })); }); });
    s.listen(0, '127.0.0.1', () => resolve(s)); });
  hubProv = await providers.gcSave(null, { name: 'Hubble-like', base_url: `http://127.0.0.1:${hubServer.address().port}`, api_key: 'tok', enabled: true, config: HUB_CFG });
}
T('template provider: body is rendered with numbers, headers added, status SUCCESS completes with mapped fields', async () => {
  await hubStart(); hubMode = 'success'; await fund(1000);
  await gw.saveSettings({ enabled: true, min: 100, max: 1000, mode: 'automatic', fee_flat: 0, fee_percent: 0 });
  const p = (await db.query('INSERT INTO gift_cards(brand,name,price,provider_id,provider_sku,for_withdrawal) VALUES ($1,$2,$3,$4,$5,true) RETURNING *', ['Swiggy', 'Swiggy 200', 200, hubProv.id, 'PROD-77'])).rows[0];
  const r = await gw.request(userId, p.id, 1, 'h-ok');
  assert.equal(r.status, 'completed'); const seen = hubSeen[hubSeen.length - 1];
  assert.equal(seen.j.productId, 'PROD-77'); assert.equal(seen.j.amount, 200); assert.equal(seen.j.denominationDetails[0].quantity, 1); assert.equal(typeof seen.j.denominationDetails[0].denomination, 'number');
  assert.equal(seen.j.referenceId, r.code); assert.ok(/^[0-9a-f-]{36}$/.test(seen.h['x-request-id'])); assert.equal(seen.h.authorization, 'Bearer tok');
  const mine = (await gw.listForUser(userId)).find((x) => x.id === r.id); assert.deepEqual(mine.items, [{ code: 'GC-111', pin: '2222' }]);
});
T('template provider: PROCESSING waits, manual refund is blocked, polling completes exactly once', async () => {
  await fund(1000); hubMode = 'processing'; hubPolls = 0;
  const p = (await db.query(`SELECT * FROM gift_cards WHERE provider_sku='PROD-77'`)).rows[0];
  const r = await gw.request(userId, p.id, 1, 'h-proc');
  let row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0];
  assert.equal(row.status, 'processing'); assert.equal(row.provider_state, 'pending_provider'); assert.equal(num((await wal()).hold), 200);
  await assert.rejects(() => gw.adminAction(r.id, 'refund', { adminId: null, reason: 'x' }), /still processing/);
  await assert.rejects(() => gw.adminAction(r.id, 'complete', { adminId: null, codes: 'MANUAL' }), /still processing/);
  await assert.rejects(() => gw.adminAction(r.id, 'provider', { adminId: null }), /cannot be sent/); // never a second order
  assert.equal(hubSeen.filter((x) => x.j.referenceId === row.withdrawal_code).length, 1);
  await gw.adminAction(r.id, 'provider_status', { adminId: null });
  row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0]; assert.equal(row.status, 'processing');
  await gw.adminAction(r.id, 'provider_status', { adminId: null });
  row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0]; assert.equal(row.status, 'completed');
  assert.equal(num((await wal()).hold), 0); assert.equal(num((await wal()).withdrawn), 200);
  await assert.rejects(() => gw.adminAction(r.id, 'provider_status', { adminId: null }), /not waiting/);
});
T('template provider: terminal FAILED status never completes; retry uses a NEW reference; then refund works', async () => {
  await fund(1000); hubMode = 'failed';
  const p = (await db.query(`SELECT * FROM gift_cards WHERE provider_sku='PROD-77'`)).rows[0];
  const r = await gw.request(userId, p.id, 1, 'h-fail');
  let row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0];
  assert.equal(row.status, 'pending'); assert.equal(row.provider_state, 'failed'); assert.equal(row.ref_seq, 1); assert.match(row.error, /failed/);
  hubMode = 'success'; await gw.adminAction(r.id, 'provider', { adminId: null });
  const last = hubSeen[hubSeen.length - 1]; assert.equal(last.j.referenceId, row.withdrawal_code + '1');
  row = (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0]; assert.equal(row.status, 'completed');
});
T('background poller picks up pending provider orders', async () => {
  await fund(1000); hubMode = 'processing'; hubPolls = 5; // next poll answers SUCCESS
  const p = (await db.query(`SELECT * FROM gift_cards WHERE provider_sku='PROD-77'`)).rows[0];
  const r = await gw.request(userId, p.id, 1, 'h-bg');
  await db.query(`UPDATE gift_withdrawals SET updated_at=now()-interval '5 minutes' WHERE id=$1`, [r.id]);
  assert.ok((await gw.pollAllPending()) >= 1);
  assert.equal((await db.query('SELECT status FROM gift_withdrawals WHERE id=$1', [r.id])).rows[0].status, 'completed');
  hubServer.close();
});
