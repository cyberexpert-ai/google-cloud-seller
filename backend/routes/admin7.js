'use strict';
// Admin tools, release 2.1: overview numbers, notes on users, canned replies, to-do list, feedback inbox, chat tags/notes/transcript, CSV exports, site notice.
const router = require('express').Router();
const db = require('../db');
const { requireAdmin, audit } = require('../middleware/auth');
const { AppError } = require('../services/wallet');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const id = (req) => parseInt(req.params.id, 10);
const UUID = /^[0-9a-f-]{36}$/i;

router.get('/overview', requireAdmin('read'), wrap(async (_req, res) => {
  const one = async (q) => (await db.query(q)).rows[0];
  const [u, l, w, t, c, f, g] = await Promise.all([
    one(`SELECT count(*)::int total, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int today, count(*) FILTER (WHERE created_at > now() - interval '7 days')::int week FROM users`),
    one(`SELECT count(*) FILTER (WHERE status IN ('pending','under_review'))::int pending, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int today FROM listings`),
    one(`SELECT count(*) FILTER (WHERE status IN ('pending','processing'))::int pending, coalesce(sum(amount) FILTER (WHERE status IN ('pending','processing')),0)::float pending_amount, coalesce(sum(amount) FILTER (WHERE status='paid' AND paid_at > now() - interval '7 days'),0)::float paid_week FROM withdrawals`),
    one(`SELECT count(*) FILTER (WHERE status IN ('open','in_progress'))::int open FROM support_tickets`),
    one(`SELECT count(*) FILTER (WHERE status='open')::int open, count(*) FILTER (WHERE status='open' AND unread_admin>0)::int waiting FROM live_chats`),
    one(`SELECT count(*) FILTER (WHERE status='new')::int fresh, round(avg(rating),1)::float rating FROM user_feedback`),
    one(`SELECT count(*) FILTER (WHERE NOT done)::int open FROM admin_tasks`),
  ]);
  res.json({ users: u, listings: l, withdrawals: w, tickets: t, chats: c, feedback: f, tasks: g });
}));

// ---- notes on users (visible to admins only) ----
router.get('/user-notes', requireAdmin('read'), wrap(async (req, res) => {
  const k = String(req.query.user || '').trim(); if (!k) throw new AppError('Enter an email or user id', 400);
  const u = (await db.query(UUID.test(k) ? 'SELECT id,full_name,email FROM users WHERE id=$1' : 'SELECT id,full_name,email FROM users WHERE lower(email)=lower($1)', [k])).rows[0];
  if (!u) throw new AppError('User not found', 404);
  res.json({ user: u, notes: (await db.query('SELECT n.id,n.body,n.created_at,a.email AS admin FROM admin_user_notes n LEFT JOIN admins a ON a.id=n.admin_id WHERE n.user_id=$1 ORDER BY n.id DESC LIMIT 100', [u.id]).catch(() => db.query('SELECT id,body,created_at,NULL AS admin FROM admin_user_notes WHERE user_id=$1 ORDER BY id DESC LIMIT 100', [u.id]))).rows });
}));
router.post('/user-notes', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const body = String(b.body || '').trim().slice(0, 1000); if (!body || !UUID.test(b.user_id || '')) throw new AppError('Write a note first', 400);
  const r = (await db.query('INSERT INTO admin_user_notes (user_id, admin_id, body) VALUES ($1,$2,$3) RETURNING id', [b.user_id, req.admin.id, body])).rows[0];
  await audit(req, 'user_note_add', 'user', b.user_id); res.json(r);
}));
router.delete('/user-notes/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM admin_user_notes WHERE id=$1', [id(req)]); res.json({ ok: true }); }));

// ---- canned replies ----
router.get('/canned', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT id,title,body,sort_order FROM canned_replies ORDER BY sort_order,id')).rows)));
router.post('/canned', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const title = String(b.title || '').trim().slice(0, 60); const body = String(b.body || '').trim().slice(0, 1000); if (!title || !body) throw new AppError('Title and text are required', 400);
  res.json((await db.query('INSERT INTO canned_replies (title, body, sort_order) VALUES ($1,$2,$3) RETURNING id', [title, body, Number.isInteger(b.sort_order) ? b.sort_order : 100])).rows[0]);
}));
router.put('/canned/:id', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const title = String(b.title || '').trim().slice(0, 60); const body = String(b.body || '').trim().slice(0, 1000); if (!title || !body) throw new AppError('Title and text are required', 400);
  await db.query('UPDATE canned_replies SET title=$2, body=$3 WHERE id=$1', [id(req), title, body]); res.json({ ok: true });
}));
router.delete('/canned/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM canned_replies WHERE id=$1', [id(req)]); res.json({ ok: true }); }));

// ---- to-do list ----
router.get('/tasks', requireAdmin('read'), wrap(async (_req, res) => res.json((await db.query('SELECT id,title,done,due FROM admin_tasks ORDER BY done, due NULLS LAST, id DESC LIMIT 200')).rows)));
router.post('/tasks', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const title = String(b.title || '').trim().slice(0, 140); if (!title) throw new AppError('Write the task', 400);
  res.json((await db.query('INSERT INTO admin_tasks (title, due) VALUES ($1,$2) RETURNING id,title,done,due', [title, /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : null])).rows[0]);
}));
router.put('/tasks/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('UPDATE admin_tasks SET done=$2 WHERE id=$1', [id(req), Boolean((req.body || {}).done)]); res.json({ ok: true }); }));
router.delete('/tasks/:id', requireAdmin('*'), wrap(async (req, res) => { await db.query('DELETE FROM admin_tasks WHERE id=$1', [id(req)]); res.json({ ok: true }); }));

// ---- feedback inbox ----
router.get('/feedback', requireAdmin('read'), wrap(async (req, res) => {
  const st = ['new', 'planned', 'done', 'declined'].includes(req.query.status) ? req.query.status : null;
  res.json((await db.query(`SELECT f.id,f.kind,f.rating,f.body,f.status,f.admin_note,f.created_at,u.email,u.full_name FROM user_feedback f LEFT JOIN users u ON u.id=f.user_id WHERE ($1::text IS NULL OR f.status=$1) ORDER BY f.id DESC LIMIT 200`, [st])).rows);
}));
router.put('/feedback/:id', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; if (!['new', 'planned', 'done', 'declined'].includes(b.status)) throw new AppError('Invalid status', 400);
  await db.query('UPDATE user_feedback SET status=$2, admin_note=$3 WHERE id=$1', [id(req), b.status, String(b.admin_note || '').slice(0, 500)]); await audit(req, 'feedback_update', 'feedback', id(req)); res.json({ ok: true });
}));

// ---- live chat: tags, private note, transcript ----
router.put('/livechat/:id/meta', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const tags = String(b.tags || '').split(',').map((t) => t.trim().toLowerCase().replace(/[^a-z0-9 -]/g, '').slice(0, 20)).filter(Boolean).slice(0, 6).join(',');
  await db.query('UPDATE live_chats SET tags=$2, admin_note=$3 WHERE id=$1', [id(req), tags, String(b.note || '').slice(0, 500)]); res.json({ ok: true, tags });
}));
router.get('/livechat/:id/transcript', requireAdmin('read'), wrap(async (req, res) => {
  const c = (await db.query('SELECT c.id, c.guest_name, c.guest_contact, u.email FROM live_chats c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=$1', [id(req)])).rows[0]; if (!c) throw new AppError('Chat not found', 404);
  const m = (await db.query('SELECT sender, body, created_at FROM live_chat_messages WHERE chat_id=$1 ORDER BY id', [c.id])).rows;
  const txt = `Chat #${c.id} with ${c.email || c.guest_name || 'guest'} ${c.guest_contact ? `(${c.guest_contact})` : ''}\n\n` + m.map((x) => `[${new Date(x.created_at).toISOString().replace('T', ' ').slice(0, 19)}] ${x.sender === 'admin' ? 'Support' : x.sender === 'user' ? 'Visitor' : 'System'}: ${x.body}`).join('\n');
  res.set('content-type', 'text/plain; charset=utf-8').set('content-disposition', `attachment; filename=chat-${c.id}.txt`).send(txt);
}));

// ---- more CSV exports ----
const csvCell = (v) => { const s = v instanceof Date ? v.toISOString() : String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
const EXPORTS = {
  users: 'SELECT id,full_name,email,status,created_at FROM users ORDER BY created_at',
  tickets: 'SELECT ticket_code,category,subject,status,priority,created_at FROM support_tickets ORDER BY created_at',
  feedback: 'SELECT id,kind,rating,status,body,created_at FROM user_feedback ORDER BY id',
  chats: 'SELECT id,status,guest_name,guest_contact,tags,created_at,last_message_at FROM live_chats ORDER BY id',
  team: 'SELECT name,title AS designation,department,published,created_at FROM team_members ORDER BY sort_order,id',
};
router.get('/export2/:what', requireAdmin('export'), wrap(async (req, res) => {
  const q = EXPORTS[req.params.what]; if (!q) throw new AppError('Unknown export', 404);
  const rows = (await db.query(q)).rows;
  await audit(req, 'export', req.params.what);
  res.set('content-type', 'text/csv').set('content-disposition', `attachment; filename=${req.params.what}.csv`).send([Object.keys(rows[0] || {}).join(','), ...rows.map((r) => Object.values(r).map(csvCell).join(','))].join('\n'));
}));
router.get('/export2', requireAdmin('export'), (_req, res) => res.json(Object.keys(EXPORTS)));

// ---- site notice (banner shown to every signed-in user) ----
router.get('/notice', requireAdmin('read'), wrap(async (_req, res) => res.json(await db.getSetting('site_notice', { enabled: false, text: '', level: 'info' }))));
router.put('/notice', requireAdmin('*'), wrap(async (req, res) => {
  const b = req.body || {}; const v = { enabled: Boolean(b.enabled), text: String(b.text || '').trim().slice(0, 300), level: ['info', 'warn', 'ok'].includes(b.level) ? b.level : 'info' };
  await db.setSetting('site_notice', v); await audit(req, 'site_notice', 'settings'); res.json(v);
}));

module.exports = router;
