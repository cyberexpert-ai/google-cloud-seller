'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/v19.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const d = process.env.STORE_DB_TEST === '1' ? test : test.skip;

d('team: seed, publish rules, photo size', async () => {
  const db = require('../backend/db'); const team = require('../backend/services/team');
  await db.query('DELETE FROM team_members'); await db.setSetting('team_seeded', false);
  assert.strictEqual(await team.seed(), 520);
  assert.strictEqual(await team.seed(), 0); // runs once, so admin deletions persist
  const pub = await team.list({ publishedOnly: true });
  assert.strictEqual(pub.total, 1); assert.strictEqual(pub.rows[0].slug, 'tanay-sardar'); assert.ok(pub.rows[0].is_founder);
  const all = await team.list({ publishedOnly: false, per: 50 }); assert.strictEqual(all.total, 520);
  assert.ok(await team.get('tanay-sardar') && !(await team.get(all.rows[5].slug, true)));
  const m = all.rows.find((r) => !r.is_founder);
  assert.strictEqual(await team.bulkPublish([m.id], true), 1); assert.ok(await team.get(m.slug, true));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEklEQVR4nGP4z8Dwn4GBgQEAFAAC/2JY6wAAAABJRU5ErkJggg==', 'base64');
  const f = path.join(os.tmpdir(), 'tp.png'); fs.writeFileSync(f, png);
  assert.deepStrictEqual(team.dims(f), { w: 3, h: 2 });
  const added = await team.save(null, { name: 'Test Person', title: 'Tester', department: 'QA', published: true, links: { linkedin: 'https://x.example/a', website: 'javascript:alert(1)' } });
  assert.deepStrictEqual(added.links, { linkedin: 'https://x.example/a' }); // unsafe links dropped
  const again = await team.save(null, { name: 'Test Person', title: 'Tester 2' }); assert.notStrictEqual(again.slug, added.slug);
  assert.ok(await team.remove(added.id));
});

d('live chat: guest, reply, close, limits', async () => {
  const db = require('../backend/db'); const chat = require('../backend/services/liveChat');
  const r = await chat.send({ userId: null, token: null, ipHash: 'h', body: '  Hello support ', name: 'Ria', contact: 'ria@example.com' });
  assert.ok(r.token && r.token.length >= 20); assert.strictEqual(r.messages.length, 2); assert.strictEqual(r.messages[0].body, 'Hello support'); assert.strictEqual(r.messages[1].sender, 'system');
  const st = await chat.state({ token: r.token }); assert.strictEqual(st.chat.id, r.chatId);
  assert.strictEqual((await chat.state({ token: 'wrong-token-wrong-token-1' })).chat, null); // another visitor cannot read it
  const inbox = await chat.adminList('open'); const row = inbox.find((c) => Number(c.id) === r.chatId); assert.ok(row && row.unread_admin === 1);
  await chat.adminReply(r.chatId, 'Hi Ria, how can I help?');
  const after = await chat.state({ token: r.token, after: r.messages.at(-1).id }); assert.strictEqual(after.messages.at(-1).sender, 'admin');
  const r2 = await chat.send({ userId: null, token: r.token, body: 'Thanks' }); assert.strictEqual(r2.token, null); assert.strictEqual(r2.chatId, r.chatId);
  await assert.rejects(() => chat.send({ userId: null, token: r.token, body: '   ' }), /Type a message/);
  for (let i = 0; i < 10; i++) await chat.send({ userId: null, token: r.token, body: 'm' + i });
  await assert.rejects(() => chat.send({ userId: null, token: r.token, body: 'one too many' }), /too quickly/);
  assert.ok(await chat.close({ token: r.token })); assert.strictEqual((await chat.state({ token: r.token })).chat, null);
  await chat.saveSettings({ livechat_enabled: false });
  await assert.rejects(() => chat.send({ userId: null, token: null, body: 'hi' }), /switched off/);
  await chat.saveSettings({ livechat_enabled: true, support_whatsapp: '+91 98765 43210' });
  assert.strictEqual((await chat.publicState()).whatsapp, 'https://wa.me/919876543210');
  await assert.rejects(() => chat.saveSettings({ support_whatsapp: '12' }), /digits/);
  await chat.adminDelete(r.chatId);
});

d('phone OTP policy', async () => {
  const db = require('../backend/db'); const fb = require('../backend/services/firebase');
  fb.verifyIdToken = async (t) => JSON.parse(t); // stand-in for Google: the token is the claims
  const { signInWithFirebase } = require('../backend/services/firebaseAuth');
  const tag = Date.now(); const claims = (n, extra = {}) => JSON.stringify({ uid: `u${tag}${n}`, email: `p${tag}${n}@example.com`, emailVerified: true, name: 'Pat', provider: 'password', phone: null, ...extra });
  await db.setSetting('phone_otp_mode', 'off');
  const a = await signInWithFirebase({ idToken: claims(1) }); assert.ok(a.user || a.id || a);
  await db.setSetting('phone_otp_mode', 'register');
  await assert.rejects(() => signInWithFirebase({ idToken: claims(2) }), (e) => e.status === 428 && e.apiCode === 'phone_required');
  assert.strictEqual((await db.query('SELECT 1 FROM users WHERE email=$1', [`p${tag}2@example.com`])).rowCount, 0); // no account before the phone is verified
  await signInWithFirebase({ idToken: claims(1) }); // existing users are not forced in register mode
  const ph = `+9198${String(tag).slice(-8)}`; await signInWithFirebase({ idToken: claims(2, { phone: ph }) });
  const u2 = (await db.query('SELECT phone,phone_verified FROM users WHERE email=$1', [`p${tag}2@example.com`])).rows[0]; assert.strictEqual(u2.phone, ph); assert.ok(u2.phone_verified);
  await assert.rejects(() => signInWithFirebase({ idToken: claims(3, { phone: ph }) }), (e) => e.status === 409); // one phone, one account
  await db.setSetting('phone_otp_mode', 'login');
  await assert.rejects(() => signInWithFirebase({ idToken: claims(1) }), (e) => e.apiCode === 'phone_required'); // unverified existing user is asked
  await signInWithFirebase({ idToken: claims(2) }); // verified one passes without a fresh phone claim
  await db.setSetting('phone_otp_mode', 'off');
});
