'use strict';
// Needs a database (STORE_DB_TEST=1). Covers: webhook POST not swallowed by the HTML 404, bot register/login flow, no logout.
const test = require('node:test'); const assert = require('node:assert');
const express = require('express'); const http = require('http');
test('notFound only answers GET/HEAD; later POST routes stay reachable', async () => {
  const { notFound } = require('../backend/routes/seoRoutes');
  const app = express(); app.use(notFound); app.post('/telegram/x/abc', (req, res) => res.json({ ok: true }));
  app.use((req, res) => res.status(418).end());
  const srv = http.createServer(app).listen(0); const port = srv.address().port;
  const post = await fetch(`http://127.0.0.1:${port}/telegram/x/abc`, { method: 'POST' });
  assert.equal(post.status, 200);
  const get = await fetch(`http://127.0.0.1:${port}/nope`); assert.equal(get.status, 404);
  srv.close();
});
if (process.env.STORE_DB_TEST) test('bot email/password register, verify, login, no logout', async () => {
  const db = require('../backend/db'); const flow = require('../bot/authFlow');
  const sent = []; const mk = (id, text, cb) => ({ from: { id, username: 'u' }, message: cb ? undefined : { text }, callbackQuery: cb ? { data: cb } : undefined,
    reply: async (m) => { sent.push(m); }, deleteMessage: async () => { sent.push('DELETED'); }, answerCbQuery: async () => {} });
  const email = `bot${Date.now()}@example.com`; const tid = 9000000 + Math.floor(Math.random() * 99999);
  const mm = async () => ({}); const o = { mainMenu: mm };
  await flow.handle(mk(tid, '/register'), o); await flow.handle(mk(tid, 'Bot User'), o); await flow.handle(mk(tid, email), o);
  await flow.handle(mk(tid, 'abc12345'), o);
  assert.ok(sent.includes('DELETED'), 'password message deleted');
  const u = (await db.query('SELECT id,email_verified FROM users WHERE email=$1', [email])).rows[0]; assert.ok(u);
  await flow.handle(mk(tid, null, 'auth_done'), o);
  assert.equal((await db.query('SELECT 1 FROM telegram_accounts WHERE telegram_id=$1', [tid])).rowCount, 0, 'not linked before verification');
  await db.query('UPDATE users SET email_verified=true WHERE id=$1', [u.id]);
  await flow.handle(mk(tid, null, 'auth_done'), o);
  assert.equal((await db.query('SELECT 1 FROM telegram_accounts WHERE telegram_id=$1', [tid])).rowCount, 1, 'linked after verification');
  // second telegram account logs in with email+password
  const t2 = tid + 1; await flow.handle(mk(t2, '/login'), o); await flow.handle(mk(t2, email), o); await flow.handle(mk(t2, 'wrongpass1'), o);
  assert.equal((await db.query('SELECT 1 FROM telegram_accounts WHERE telegram_id=$1', [t2])).rowCount, 0);
  await flow.handle(mk(t2, '/login'), o); await flow.handle(mk(t2, email), o); await flow.handle(mk(t2, 'abc12345'), o);
  assert.equal((await db.query('SELECT 1 FROM telegram_accounts WHERE telegram_id=$1', [t2])).rowCount, 0, 'one website account cannot link two telegram accounts');
  const fs = require('fs'); for (const f of ['bot/seller/index.js', 'bot/support/index.js', 'bot/authFlow.js']) assert.ok(!/logout|unlink/i.test(fs.readFileSync(require('path').join(__dirname, '..', f), 'utf8').replace(/no logout/gi, '')), f);
  await db.query('DELETE FROM users WHERE id=$1', [u.id]);
});
