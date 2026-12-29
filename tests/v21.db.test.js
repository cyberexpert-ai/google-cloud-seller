'use strict';
// Needs a throwaway database with migrations applied: STORE_DB_TEST=1 DATABASE_URL=... node --test tests/v21.db.test.js
const test = require('node:test');
const assert = require('node:assert');
const d = process.env.STORE_DB_TEST === '1' ? test : test.skip;

d('seller tools and admin tools over HTTP', async () => {
  const express = require('express'); const db = require('../backend/db');
  const email = `t21-${Date.now()}@example.com`;
  const u = (await db.query(`INSERT INTO users (full_name,email,status) VALUES ('T21',$1,'active') RETURNING id`, [email])).rows[0];
  await db.query('INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [u.id]);
  const app = express(); app.use(express.json());
  app.use((req, _r, n) => { req.user = { id: u.id }; req.admin = { id: null, permissions: ['*'] }; n(); });
  app.use('/api', require('../backend/routes/user7')); app.use('/api/admin', require('../backend/routes/admin7'));
  app.use((e, _q, r, _n) => { if (!e.status) console.error('ERR', e.message); r.status(e.status || 500).json({ error: e.message }); });
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}/api`;
  const call = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j }; };
  try {
    // prefs: validated, merged
    assert.strictEqual((await call('PUT', '/prefs', { accent: 'blue', density: 'compact' })).s, 200);
    assert.strictEqual((await call('PUT', '/prefs', { accent: 'pink' })).s, 400);
    assert.strictEqual((await call('PUT', '/prefs', { start: 'evil' })).s, 400);
    const p = (await call('PUT', '/prefs', { font: 'large', widgets: ['balance', 'nope'] })).j.prefs;
    assert.deepStrictEqual([p.accent, p.density, p.font, p.widgets], ['blue', 'compact', 'large', ['balance']]);
    // goals
    assert.strictEqual((await call('POST', '/goals', { title: 'x', target: 0 })).s, 400);
    const g = (await call('POST', '/goals', { title: 'New phone', target: 20000, due: '2027-03-01' })).j;
    assert.strictEqual(Number((await call('PUT', `/goals/${g.id}`, { saved: 5000 })).j.saved), 5000);
    assert.strictEqual((await call('PUT', `/goals/${g.id}`, { done: true })).j.done, true);
    // notes
    const n = (await call('POST', '/notes', { body: 'remember KYC' })).j; await call('PUT', `/notes/${n.id}`, { pinned: true });
    assert.strictEqual((await call('GET', '/notes')).j[0].pinned, true);
    // favourites
    const slug = (await db.query('SELECT slug FROM gift_brands LIMIT 1')).rows[0].slug;
    assert.strictEqual((await call('POST', '/favorites/toggle', { ref: slug })).j.favorite, true);
    assert.strictEqual((await call('GET', '/favorites')).j.length, 1);
    assert.strictEqual((await call('POST', '/favorites/toggle', { ref: slug })).j.favorite, false);
    assert.strictEqual((await call('POST', '/favorites/toggle', { ref: 'no-such-brand' })).s, 404);
    // feedback
    assert.strictEqual((await call('POST', '/feedback', { body: 'hi' })).s, 400);
    assert.strictEqual((await call('POST', '/feedback', { kind: 'feature', rating: 5, body: 'Please add dark mode for the dashboard' })).s, 200);
    // summary + badges
    const s = (await call('GET', '/summary')).j; assert.strictEqual(s.series.length, 12); assert.ok(s.badges.length >= 14); assert.ok(s.badges.find((b) => b.key === 'goal_getter').earned);
    // site notice
    assert.strictEqual((await call('GET', '/notice')).j, null);
    await call('PUT', '/admin/notice', { enabled: true, text: 'Maintenance at 2 AM', level: 'warn' });
    assert.strictEqual((await call('GET', '/notice')).j.text, 'Maintenance at 2 AM');
    await call('PUT', '/admin/notice', { enabled: false, text: '' });
    // admin
    const ov = (await call('GET', '/admin/overview')).j; assert.ok(ov.users.total >= 1 && ov.feedback.fresh >= 1);
    assert.strictEqual((await call('GET', '/admin/user-notes?user=nobody@x.com')).s, 404);
    await call('POST', '/admin/user-notes', { user_id: u.id, body: 'Verified by phone' });
    assert.strictEqual((await call('GET', `/admin/user-notes?user=${email}`)).j.notes.length, 1);
    assert.ok((await call('GET', '/admin/canned')).j.length >= 6);
    const t = (await call('POST', '/admin/tasks', { title: 'Review gift brands' })).j; await call('PUT', `/admin/tasks/${t.id}`, { done: true });
    const fb = (await call('GET', '/admin/feedback?status=new')).j[0]; assert.strictEqual((await call('PUT', `/admin/feedback/${fb.id}`, { status: 'planned', admin_note: 'soon' })).s, 200);
    const csv = (await call('GET', '/admin/export2/users')).j; assert.ok(String(csv).includes(email)); assert.strictEqual((await call('GET', '/admin/export2/passwords')).s, 404);
    const c = (await db.query(`INSERT INTO live_chats (guest_name) VALUES ('Visitor') RETURNING id`)).rows[0]; await db.query(`INSERT INTO live_chat_messages (chat_id,sender,body) VALUES ($1,'user','hello')`, [c.id]);
    assert.strictEqual((await call('PUT', `/admin/livechat/${c.id}/meta`, { tags: 'Payment, Urgent!!', note: 'vip' })).j.tags, 'payment,urgent');
    assert.ok(String((await call('GET', `/admin/livechat/${c.id}/transcript`)).j).includes('Visitor: hello'));
  } finally { srv.close(); }
});
