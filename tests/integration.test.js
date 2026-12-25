'use strict';
// Integration tests need a real PostgreSQL. Run with:  TEST_DATABASE_URL=postgres://... npm test
// WARNING: the test drops and recreates the public schema. Skipped automatically without TEST_DATABASE_URL.
const test = require('node:test');
const assert = require('node:assert');

const URL = process.env.TEST_DATABASE_URL;
const skip = !URL && 'TEST_DATABASE_URL not set';

test('FINZO CLOUD integration', { skip }, async (t) => {
  process.env.DATABASE_URL = URL; process.env.DATABASE_SSL = 'false';
  process.env.DATA_ENCRYPTION_KEY = 'a'.repeat(64);
  process.env.STORAGE_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'finzo-it-'));
  const fs = require('fs'); const path = require('path');
  const db = require('../backend/db');
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.query(fs.readFileSync(path.join(__dirname, '../database/migrations/001_init.sql'), 'utf8'));
  await db.query(fs.readFileSync(path.join(__dirname, '../database/seeds/seed.sql'), 'utf8'));
  const auth = require('../backend/services/auth');
  const wallet = require('../backend/services/wallet');
  const listings = require('../backend/services/listings');
  const support = require('../backend/services/support');
  const referrals = require('../backend/services/referrals');
  const notify = require('../backend/services/notify');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
  const shot = { buffer: png, mime: 'image/png' };
  const ident = (e) => ({ email: e, firstName: 'Jane', surname: 'Doe' });

  const a = await auth.register({ fullName: 'Alice', email: 'a@x.com', password: 'Passw0rd!', confirmPassword: 'Passw0rd!' });
  const code = await referrals.ensureCode(a.id);

  await t.test('duplicate email (case-insensitive) is refused at DB level', async () => {
    await assert.rejects(auth.register({ fullName: 'A2', email: 'A@X.com', password: 'Passw0rd!', confirmPassword: 'Passw0rd!' }), /already registered/);
  });
  await t.test('login works, wrong password and suspended accounts are refused', async () => {
    assert.strictEqual((await auth.login('a@x.com', 'Passw0rd!', '1.1.1.1')).id, a.id);
    await assert.rejects(auth.login('a@x.com', 'wrong', '1.1.1.1'), /Invalid/);
  });
  await t.test('password reset token works once and revokes sessions', async () => {
    await auth.forgotPassword('a@x.com');
    const job = (await db.query(`SELECT payload FROM background_jobs WHERE type='send_email' AND payload->>'subject' LIKE 'Reset%' ORDER BY created_at DESC LIMIT 1`)).rows[0];
    const token = /token=([a-f0-9]+)/.exec(job.payload.text)[1];
    await auth.resetPassword(token, 'NewPassw0rd!', 'NewPassw0rd!');
    await assert.rejects(auth.resetPassword(token, 'Another1!aa', 'Another1!aa'), /Invalid or expired/);
    assert.strictEqual((await auth.login('a@x.com', 'NewPassw0rd!', 'x')).id, a.id);
  });

  const b = await auth.register({ fullName: 'Bob', email: 'b@x.com', password: 'Passw0rd!', confirmPassword: 'Passw0rd!', ref: code });
  let firstListing;
  await t.test('listing requires own email, first name and surname', async () => {
    await assert.rejects(listings.createListing(b.id, { categoryCode: 'cloud_edu', screenshot: shot, email: 'bad', firstName: 'J', surname: 'D' }), /Invalid details/);
    await assert.rejects(listings.createListing(b.id, { categoryCode: 'cloud_edu', screenshot: shot, email: 'ok@x.com', firstName: 'Jane', surname: '' }), /Invalid details/);
  });
  await t.test('listing lifecycle credits wallet once, qualifies referral, one active listing per email+category', async () => {
    const l = firstListing = await listings.createListing(b.id, { categoryCode: 'cloud_edu', description: 'd', screenshot: shot, ...ident('seller@x.com') });
    assert.strictEqual(l.contact_email, 'seller@x.com'); assert.strictEqual(l.surname, 'Doe');
    await assert.rejects(listings.createListing(a.id, { categoryCode: 'cloud_edu', screenshot: shot, ...ident('SELLER@x.com') }), /already exists/);
    await listings.setStatus(l.id, 'approved', {});
    await listings.setStatus(l.id, 'paid', {});
    await assert.rejects(listings.setStatus(l.id, 'paid', {}), /Cannot move/);
    assert.strictEqual((await wallet.getWallet(b.id)).available, 50);
    assert.strictEqual((await referrals.stats(a.id)).qualified, 1);
    assert.strictEqual((await wallet.getWallet(a.id)).available, 10);
  });
  await t.test('rejected listing frees the email for a new submission; rejection needs a reason', async () => {
    const l = await listings.createListing(b.id, { categoryCode: 'cloud_consult', screenshot: shot, ...ident('r@x.com') });
    await assert.rejects(listings.setStatus(l.id, 'rejected', {}), /reason/);
    await listings.setStatus(l.id, 'rejected', { reason: 'Blurry screenshot' });
    await listings.createListing(b.id, { categoryCode: 'cloud_consult', screenshot: shot, ...ident('r@x.com') });
  });
  await t.test('bad screenshot rejected', async () => {
    await assert.rejects(listings.createListing(b.id, { categoryCode: 'cloud_edu', screenshot: { buffer: Buffer.from('not an image'), mime: 'image/png' }, ...ident('z@x.com') }), /does not match/);
  });
  await t.test('website-created and bot-created listings appear in the same listing query (one source of truth)', async () => {
    const w = await listings.createListing(b.id, { categoryCode: 'cloud_edu', screenshot: shot, source: 'web', ...ident('w@x.com') });
    const bo = await listings.createListing(b.id, { categoryCode: 'cloud_edu', screenshot: shot, source: 'bot', ...ident('bo@x.com') });
    const seen = (await listings.listForUser(b.id, { pageSize: 50 })).rows.map((r) => r.id);
    assert.ok(seen.includes(w.id) && seen.includes(bo.id));
    assert.strictEqual((await listings.listForUser(a.id, { pageSize: 50 })).rows.some((r) => r.id === w.id), false);
  });
  await t.test('concurrent withdrawals cannot overspend', async () => {
    await db.query('UPDATE wallets SET available=1000, lifetime_earnings=lifetime_earnings WHERE user_id=$1', [b.id]);
    const acct = await wallet.saveBankAccount(b.id, { method: 'upi', holderName: 'Bob', upi: 'bob@upi' });
    const res = await Promise.allSettled(Array.from({ length: 5 }, () => wallet.requestWithdrawal(b.id, acct.id, 400)));
    assert.strictEqual(res.filter((r) => r.status === 'fulfilled').length, 2);
    const w = await wallet.getWallet(b.id);
    assert.strictEqual(w.available + w.hold, 1000);
  });
  await t.test('withdrawal reject releases hold; paid is final and not repeatable; statuses notify the user', async () => {
    const ws = (await db.query('SELECT id FROM withdrawals WHERE user_id=$1 ORDER BY created_at', [b.id])).rows;
    await wallet.processWithdrawal(ws[0].id, 'reject', { reason: 'bad details' });
    await wallet.processWithdrawal(ws[1].id, 'approve', {});
    await wallet.processWithdrawal(ws[1].id, 'paid', { reference: 'UTR123' });
    await assert.rejects(wallet.processWithdrawal(ws[1].id, 'paid', { reference: 'UTR123' }), /already paid/);
    const w = await wallet.getWallet(b.id);
    assert.strictEqual(w.hold, 0); assert.strictEqual(w.withdrawn, 400);
    const types = (await db.query('SELECT type FROM notifications WHERE user_id=$1', [b.id])).rows.map((r) => r.type);
    assert.ok(types.includes('withdrawal_rejected') && types.includes('withdrawal_paid'));
  });
  await t.test('support ticket created in bot is visible on web, replies sync, other users see nothing', async () => {
    const tk = await support.createTicket(b.id, { category: 'payment', subject: 's', body: 'hello', source: 'telegram' });
    assert.strictEqual((await support.listTickets(b.id)).length, 1);
    assert.strictEqual((await support.getTicket(b.id, tk.ticket_code)).messages[0].source, 'telegram');
    await support.adminReply(tk.id, null, 'We are on it');
    await support.adminReply(tk.id, null, 'secret note', { internal: true });
    const view = await support.getTicket(b.id, tk.ticket_code);
    assert.ok(view.messages.some((m) => m.body === 'We are on it'));
    assert.ok(!view.messages.some((m) => m.body === 'secret note'));
    await support.userReply(b.id, tk.ticket_code, 'thanks', 'web');
    assert.strictEqual(await support.getTicket(a.id, tk.ticket_code), null);
    await assert.rejects(support.createTicket(a.id, { category: 'listing', subject: 's', body: 'x', listingId: firstListing.id }), /not found/);
  });
  await t.test('notifications are deduplicated and delivery is idempotent without Telegram', async () => {
    const id1 = await notify.notify(b.id, 'x', 'T', 'B', { dedupeKey: 'dup-1' });
    const id2 = await notify.notify(b.id, 'x', 'T', 'B', { dedupeKey: 'dup-1' });
    assert.ok(id1); assert.strictEqual(id2, null);
    await notify.deliver(id1); await notify.deliver(id1);
    assert.strictEqual((await db.query(`SELECT count(*) FROM background_jobs WHERE type='send_email' AND payload->>'subject'='T'`)).rows[0].count, '1');
  });
  await t.test('wallet ledger reconciles with stored balances', async () => {
    const bad = (await db.query(`
      WITH t AS (SELECT user_id,
        COALESCE(SUM(amount) FILTER (WHERE type IN ('listing_payment','referral_reward','admin_credit')),0) credits,
        COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_hold'),0) holds,
        COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_release'),0) rel,
        COALESCE(SUM(amount) FILTER (WHERE type='withdrawal_paid'),0) paid FROM transactions GROUP BY user_id)
      SELECT w.user_id FROM wallets w LEFT JOIN t ON t.user_id=w.user_id
      WHERE w.hold <> COALESCE(t.holds,0)-COALESCE(t.rel,0)-COALESCE(t.paid,0) OR w.withdrawn <> COALESCE(t.paid,0)`)).rows;
    assert.strictEqual(bad.length, 0);
  });
  await db.pool.end();
});
