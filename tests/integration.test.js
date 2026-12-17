// Runs against a real PostgreSQL: TEST_DATABASE_URL=postgres://... npm test
const url = process.env.TEST_DATABASE_URL;
const test = require('node:test');
const assert = require('node:assert');
if (!url) { test('integration (skipped: set TEST_DATABASE_URL)', { skip: true }, () => {}); return; }
process.env.DATABASE_URL = url;
process.env.ENCRYPTION_KEY = 'integration-key';
process.env.ADMIN_CHAT_ID = '999';

const { pool, query } = require('../backend/db');
const { migrate } = require('../database/migrate');
const users = require('../backend/services/users');
const listings = require('../backend/services/listings');
const wallet = require('../backend/services/wallet');
const settings = require('../backend/services/settings');
const admin = require('../backend/services/admin');
const attachments = require('../backend/services/attachments');
const referrals = require('../backend/services/referrals');

const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32, 1)]);
const today = () => new Date().toISOString().slice(0, 10);
const rejects = async (p, code) => { try { await p; } catch (e) { assert.equal(e.code, code, e.message); return; } assert.fail('expected ' + code); };

test('full money flow', async (t) => {
  await migrate();
  await query('TRUNCATE users, pricing_rules, system_settings, admin_audit_logs RESTART IDENTITY CASCADE');
  await query("INSERT INTO pricing_rules(category, base_price, min_age_days, max_age_days) VALUES('Compute Engine', 100, 0, 30)");
  settings.invalidate();
  await settings.set('referral_reward', 10);
  await settings.set('min_withdrawal', 50);
  await settings.set('max_listing_age_days', 3);

  const { user: A } = await users.upsertTelegramUser({ id: 1001, first_name: 'A' });
  const { rows: [{ code }] } = await query('SELECT code FROM referral_codes WHERE user_id=$1', [A.id]);
  const { user: B } = await users.upsertTelegramUser({ id: 1002, first_name: 'B' }, { ref: code });
  await users.upsertTelegramUser({ id: 1001, first_name: 'A' }, { ref: code }); // existing user: no self-referral
  assert.equal((await query('SELECT count(*)::int n FROM referrals')).rows[0].n, 1);

  const att = await attachments.saveBuffer(B.id, PNG);
  const input = { project_name: 'demo-project-1', category: 'Compute Engine', description: 'Brand new compute project', details: 'us-central1', creation_date: today() };
  const l = await listings.create({ userId: B.id, source: 'bot', input, attachmentId: att.id });
  assert.match(l.listing_code, /^GCS-\d+$/);
  assert.equal(Number(l.price_quote), 100);

  const att2 = await attachments.saveBuffer(B.id, PNG);
  await rejects(listings.create({ userId: B.id, source: 'bot', input, attachmentId: att2.id }), 'DUPLICATE');
  const old = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  await rejects(listings.create({ userId: B.id, source: 'bot', input: { ...input, project_name: 'older-one', creation_date: old }, attachmentId: att2.id }), 'INELIGIBLE');
  await rejects(listings.create({ userId: B.id, source: 'bot', input: { ...input, project_name: 'secret-one', details: 'my password is x' }, attachmentId: att2.id }), 'SECRET');

  await listings.adminAction(l.id, 'review', { adminTg: 999 });
  await listings.adminAction(l.id, 'approve', { adminTg: 999 });
  let w = await wallet.getWallet(B.id);
  assert.equal(w.hold, 100); assert.equal(w.available, 0);
  const wa = await wallet.getWallet(A.id);
  assert.equal(wa.available, 10, 'referrer reward credited once the invited user has an approved listing');
  await rejects(listings.adminAction(l.id, 'approve', { adminTg: 999 }), 'BAD_STATE');

  await listings.adminAction(l.id, 'pay', { adminTg: 999 });
  await rejects(listings.adminAction(l.id, 'pay', { adminTg: 999 }), 'BAD_STATE');
  w = await wallet.getWallet(B.id);
  assert.equal(w.available, 100); assert.equal(w.hold, 0);

  const pm = await wallet.savePayoutMethod(B.id, { method: 'upi', upi_id: 'bee@okbank', holder_name: 'Bee' });
  assert.ok(!JSON.stringify(await wallet.listPayoutMethods(B.id)).includes('bee@okbank'), 'payout methods are masked');
  const wd = await wallet.requestWithdrawal({ userId: B.id, amount: 60, payoutMethodId: pm.id });
  w = await wallet.getWallet(B.id);
  assert.equal(w.available, 40); assert.equal(w.pending_withdrawals, 60);
  await wallet.adminWithdrawalAction(wd.id, 'reject', { reason: 'bad details', adminTg: 999 });
  w = await wallet.getWallet(B.id);
  assert.equal(w.available, 100); assert.equal(w.pending_withdrawals, 0);
  await rejects(wallet.adminWithdrawalAction(wd.id, 'reject', { reason: 'again', adminTg: 999 }), 'BAD_STATE');

  const wd2 = await wallet.requestWithdrawal({ userId: B.id, amount: 60, payoutMethodId: pm.id });
  await rejects(wallet.adminWithdrawalAction(wd2.id, 'pay', { reference: 'UTR123', adminTg: 999 }), 'BAD_STATE'); // must be approved first
  await wallet.adminWithdrawalAction(wd2.id, 'approve', { adminTg: 999 });
  await wallet.adminWithdrawalAction(wd2.id, 'pay', { reference: 'UTR123', adminTg: 999 });
  await rejects(wallet.adminWithdrawalAction(wd2.id, 'pay', { reference: 'UTR123', adminTg: 999 }), 'BAD_STATE');
  w = await wallet.getWallet(B.id);
  assert.equal(w.withdrawn, 60); assert.equal(w.available, 40);

  await settings.set('min_withdrawal', 20);
  // concurrency: 6 parallel requests of 30 against 40 available -> exactly one succeeds
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => wallet.requestWithdrawal({ userId: B.id, amount: 30, payoutMethodId: pm.id })));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  w = await wallet.getWallet(B.id);
  assert.equal(w.available, 10); assert.equal(w.pending_withdrawals, 30);

  // ledger invariant: available + hold + withdrawn + pending == lifetime earnings (no adjustments made)
  for (const u of [A, B]) {
    const x = await wallet.getWallet(u.id);
    assert.equal(+(x.available + x.hold + x.withdrawn + x.pending_withdrawals).toFixed(2), x.lifetime_earnings);
  }

  await wallet.adminAdjust(B.id, -5, 'correction', 999);
  await rejects(wallet.adminAdjust(B.id, -500, 'too much', 999), 'BAD_REQUEST');
  assert.equal((await wallet.getWallet(B.id)).available, 5);
  assert.ok((await query("SELECT count(*)::int n FROM admin_audit_logs WHERE action='wallet_adjust'")).rows[0].n >= 1);

  // bulk
  const text = `bulk-one, Compute Engine, ${today()}, a fine description here\nbulk-one, Compute Engine, ${today()}, a fine description here\nbad-row, Nope, ${today()}, desc long enough\nold-row, Compute Engine, ${old}, desc long enough`;
  const r = await listings.createBulk({ userId: B.id, source: 'website', text });
  assert.deepEqual([r.total, r.valid, r.duplicates, r.invalid], [4, 1, 1, 2]);

  const s = await admin.stats();
  assert.equal(s.total_users, 2);
  assert.ok(await admin.isAdmin(999));
  assert.ok(!(await admin.isAdmin(1002)));
});

test.after(() => pool.end());
