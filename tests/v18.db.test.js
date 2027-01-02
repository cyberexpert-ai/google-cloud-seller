'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/v18.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const run = process.env.STORE_DB_TEST === '1';
const d = run ? test : test.skip;
process.env.WHATSAPP_TOKEN = 'tok'; process.env.WHATSAPP_PHONE_NUMBER_ID = '123'; process.env.WHATSAPP_VERIFY_TOKEN = 'vt'; process.env.WHATSAPP_APP_SECRET = 'sec'; process.env.GEMINI_API_KEY = 'k';

const sent = [];
const realFetch = global.fetch;
function stubFetch(geminiScript = []) {
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('graph.facebook.com') && u.endsWith('/messages')) { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({}) }; }
    if (u.includes('generativelanguage.googleapis.com')) { const body = JSON.parse(init.body); stubFetch.calls.push(body); const next = geminiScript.shift(); return { ok: true, status: 200, json: async () => next }; }
    return realFetch(url, init);
  };
}
stubFetch.calls = [];

async function mkUser(db, tag) {
  const e = `${tag}-${Date.now()}@example.com`;
  const u = (await db.query(`INSERT INTO users(email,full_name,password_hash,status,email_verified) VALUES ($1,$2,'x','active',true) RETURNING id`, [e, `User ${tag}`])).rows[0];
  await db.query('INSERT INTO wallets(user_id,available,hold) VALUES ($1,1234.5,10) ON CONFLICT (user_id) DO UPDATE SET available=1234.5', [u.id]);
  return u.id;
}

d('whatsapp: signature, verification, link code and menu', async () => {
  const db = require('../backend/db'); const wa = require('../backend/services/whatsapp');
  assert.ok(wa.configured());
  assert.strictEqual(wa.verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'vt', 'hub.challenge': '777' }), '777');
  assert.strictEqual(wa.verifyChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'bad', 'hub.challenge': '777' }), null);
  const raw = Buffer.from('{"a":1}'); const sig = `sha256=${crypto.createHmac('sha256', 'sec').update(raw).digest('hex')}`;
  assert.ok(wa.verifySignature(raw, sig)); assert.ok(!wa.verifySignature(Buffer.from('{"a":2}'), sig)); assert.ok(!wa.verifySignature(raw, 'sha256=zz')); assert.ok(!wa.verifySignature(raw, undefined));
  stubFetch();
  const uid = await mkUser(db, 'wa'); const waId = '919800000001';
  await db.query('DELETE FROM whatsapp_links WHERE wa_id=$1', [waId]);
  await wa.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: 'm1-' + Date.now(), from: waId, type: 'text', text: { body: 'hi' } }] } }] }] });
  assert.match(sent.at(-1).text.body, /link your account/i); // not linked yet
  const code = await wa.makeLinkCode(uid);
  await wa.handleMessage({ id: 'm2', from: waId, type: 'text', text: { body: code } });
  assert.strictEqual(Number((await db.query('SELECT count(*) n FROM whatsapp_links WHERE wa_id=$1', [waId])).rows[0].n), 1);
  assert.strictEqual((await wa.linkWithCode('919800000002', code)).ok, false); // a code works once
  await wa.handleMessage({ id: 'm3', from: waId, type: 'text', text: { body: '1' } });
  assert.match(sent.at(-1).text.body, /1,234\.5/);
  await wa.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: 'm3', from: waId, type: 'text', text: { body: '1' } }] } }] }] });
  const n = sent.length; await wa.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: 'm3', from: waId, type: 'text', text: { body: '1' } }] } }] }] });
  assert.strictEqual(sent.length, n, 'a repeated message id is processed once');
  await wa.handleMessage({ id: 'm4', from: waId, type: 'text', text: { body: '5' } });
  assert.strictEqual(Number((await db.query('SELECT count(*) n FROM whatsapp_links WHERE wa_id=$1', [waId])).rows[0].n), 1, 'there is no unlink or logout in WhatsApp');
  global.fetch = realFetch;
});

d('assistant: tools are limited to the logged-in user, Gemini function-calling loop works', async () => {
  const db = require('../backend/db'); const ai = require('../backend/services/aiAssistant');
  const a = await mkUser(db, 'ai-a'); const b = await mkUser(db, 'ai-b');
  await db.query('UPDATE wallets SET available=777 WHERE user_id=$1', [b]);
  assert.deepStrictEqual((await ai.runTool('get_balance', { user_id: b }, a)).available, 1234.5); // a model-supplied user id is ignored
  assert.match((await ai.runTool('get_balance', {}, null)).error, /not logged in/);
  assert.ok((await ai.runTool('find_gift_brand', { query: 'myntra' }, null)).brands.length >= 1);
  const t = await ai.runTool('create_support_ticket', { subject: 'Need help', message: 'My withdrawal is slow' }, a);
  assert.ok(t.created);
  await db.setSetting('ai_settings', { enabled: true, guests: true, daily_limit: 2, guest_daily_limit: 1 });
  stubFetch([
    { candidates: [{ content: { parts: [{ functionCall: { name: 'get_balance', args: {} } }] } }] },
    { candidates: [{ content: { parts: [{ text: 'You have ₹1,234.50 available.' }] } }] },
  ]);
  const r = await ai.chat({ userId: a, message: 'What is my balance?' });
  assert.match(r.reply, /1,234/);
  const second = stubFetch.calls.at(-1).contents.at(-1).parts[0].functionResponse.response.result;
  assert.strictEqual(second.available, 1234.5);
  assert.ok(!JSON.stringify(stubFetch.calls[0].tools).includes('gift_code'));
  assert.strictEqual(Number((await db.query(`SELECT count(*) n FROM ai_messages WHERE user_id=$1`, [a])).rows[0].n), 2);
  stubFetch([{ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }]); await ai.chat({ userId: a, message: 'again' });
  await assert.rejects(() => ai.chat({ userId: a, message: 'third' }), /limit/);
  stubFetch([{ candidates: [{ content: { parts: [{ text: 'hello guest' }] } }] }]);
  assert.strictEqual((await ai.chat({ ip: '1.2.3.4', message: 'hi' })).reply, 'hello guest');
  assert.strictEqual(stubFetch.calls.at(-1).tools[0].functionDeclarations.every((x) => ['get_categories', 'search_help', 'find_gift_brand'].includes(x.name)), true);
  await assert.rejects(() => ai.chat({ ip: '1.2.3.4', message: 'hi again' }), /limit/);
  await db.setSetting('ai_settings', { enabled: true, guests: true });
  global.fetch = realFetch;
});
