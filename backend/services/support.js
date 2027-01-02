'use strict';
// One support implementation, used by website routes, Support Bot and admin. Everything is scoped by user id.
const db = require('../db');
const { notify } = require('./notify');
const realtime = require('./realtime');
const { AppError } = require('./wallet');
const ids = require('./ids');

const CATEGORIES = ['listing', 'payment', 'withdrawal', 'account', 'technical', 'other', 'giftcard'];

async function createTicket(userId, { category, subject, body, listingId = null, withdrawalId = null, source = 'web' }) {
  if (!CATEGORIES.includes(category)) throw new AppError('Invalid category');
  if (!subject || !body) throw new AppError('Subject and message required');
  if (listingId) { // ownership check: users only attach their own records
    if (!(await db.query('SELECT 1 FROM listings WHERE id=$1 AND user_id=$2', [listingId, userId])).rowCount) throw new AppError('Listing not found', 404);
  }
  if (withdrawalId) {
    if (!(await db.query('SELECT 1 FROM withdrawals WHERE id=$1 AND user_id=$2', [withdrawalId, userId])).rowCount) throw new AppError('Withdrawal not found', 404);
  }
  const t = await db.tx(async (c) => {
    const code = ids.ticketId();
    const row = (await c.query(
      `INSERT INTO support_tickets(ticket_code,user_id,category,subject,listing_id,withdrawal_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [code, userId, category, subject.slice(0, 200), listingId, withdrawalId])).rows[0];
    await c.query(`INSERT INTO support_messages(ticket_id,sender,body,source,read_by_user) VALUES ($1,'user',$2,$3,true)`, [row.id, body.slice(0, 4000), source]);
    return row;
  });
  realtime.toAdmins('ticket:new', { id: t.id, code: t.ticket_code });
  realtime.toUser(userId, 'ticket:update', { id: t.id });
  return t;
}

async function listTickets(userId, { status } = {}) {
  const p = [userId]; let w = 'user_id=$1';
  if (status) { p.push(status); w += ' AND status=$2'; }
  return (await db.query(
    `SELECT t.*, (SELECT count(*) FROM support_messages m WHERE m.ticket_id=t.id AND m.sender='admin' AND NOT m.internal AND NOT m.read_by_user) unread
       FROM support_tickets t WHERE ${w} ORDER BY updated_at DESC LIMIT 100`, p)).rows;
}

async function getTicket(userId, idOrCode) {
  const t = (await db.query('SELECT * FROM support_tickets WHERE user_id=$1 AND (id::text=$2 OR ticket_code=$2)', [userId, idOrCode])).rows[0];
  if (!t) return null;
  t.messages = (await db.query('SELECT id,sender,body,attachment_path,source,created_at FROM support_messages WHERE ticket_id=$1 AND NOT internal ORDER BY created_at', [t.id])).rows;
  await db.query(`UPDATE support_messages SET read_by_user=true WHERE ticket_id=$1 AND sender='admin' AND NOT internal`, [t.id]);
  return t;
}

async function userReply(userId, idOrCode, body, source = 'web') {
  const t = (await db.query('SELECT * FROM support_tickets WHERE user_id=$1 AND (id::text=$2 OR ticket_code=$2)', [userId, idOrCode])).rows[0];
  if (!t) throw new AppError('Ticket not found', 404);
  if (t.status === 'closed') throw new AppError('Ticket is closed', 409);
  await db.query(`INSERT INTO support_messages(ticket_id,sender,body,source,read_by_user) VALUES ($1,'user',$2,$3,true)`, [t.id, body.slice(0, 4000), source]);
  await db.query(`UPDATE support_tickets SET status=CASE WHEN status IN ('waiting_user','resolved') THEN 'open' ELSE status END, updated_at=now() WHERE id=$1`, [t.id]);
  realtime.toAdmins('ticket:message', { id: t.id });
  return t;
}

async function adminReply(ticketId, adminId, body, { internal = false } = {}) {
  const t = (await db.query('SELECT * FROM support_tickets WHERE id=$1', [ticketId])).rows[0];
  if (!t) throw new AppError('Ticket not found', 404);
  await db.tx(async (c) => {
    await c.query(`INSERT INTO support_messages(ticket_id,sender,sender_admin_id,body,internal,read_by_admin,source) VALUES ($1,'admin',$2,$3,$4,true,'admin')`, [t.id, adminId, body, internal]);
    if (!internal) {
      await c.query(`UPDATE support_tickets SET status='waiting_user', updated_at=now() WHERE id=$1`, [t.id]);
      await notify(t.user_id, 'support_reply', `Reply on ${t.ticket_code}`, body.slice(0, 500), { bot: 'support', dedupeKey: `tkt-reply:${t.id}:${Date.now()}`, q: c });
    }
  });
  realtime.toUser(t.user_id, 'ticket:update', { id: t.id });
}

async function setTicketStatus(ticketId, status, adminId) {
  if (!['open', 'in_progress', 'waiting_user', 'resolved', 'closed'].includes(status)) throw new AppError('Bad status');
  const t = (await db.query('UPDATE support_tickets SET status=$2, updated_at=now() WHERE id=$1 RETURNING *', [ticketId, status])).rows[0];
  if (!t) throw new AppError('Ticket not found', 404);
  await notify(t.user_id, 'ticket_status', `${t.ticket_code} is now ${status.replace('_', ' ')}`, null, { bot: 'support', dedupeKey: `tkt-st:${t.id}:${status}:${Date.now()}` });
  return t;
}

async function assign(ticketId, adminId, assignedBy) {
  await db.tx(async (c) => {
    await c.query('UPDATE support_tickets SET assigned_to=$2, status=CASE WHEN status=\'open\' THEN \'in_progress\' ELSE status END, updated_at=now() WHERE id=$1', [ticketId, adminId]);
    await c.query('INSERT INTO support_assignments(ticket_id,admin_id,assigned_by) VALUES ($1,$2,$3)', [ticketId, adminId, assignedBy]);
  });
}

// Automatic context for the Support Bot: the user's own rejected listings, payments, withdrawals — no IDs typed by the user.
async function context(userId) {
  const rejected = (await db.query(`SELECT id,listing_code,rejection_reason,created_at,status FROM listings WHERE user_id=$1 AND status='rejected' ORDER BY updated_at DESC LIMIT 5`, [userId])).rows;
  const payments = (await db.query(`SELECT t.txn_code,l.listing_code,t.amount,t.status,t.reference,t.created_at FROM transactions t LEFT JOIN listings l ON l.id=t.listing_id WHERE t.user_id=$1 AND t.type='listing_payment' ORDER BY t.created_at DESC LIMIT 5`, [userId])).rows;
  const withdrawals = (await db.query(`SELECT w.id,w.withdrawal_code,w.amount,w.status,w.rejection_reason,w.payment_reference,w.paid_at,w.created_at,b.masked,b.holder_name FROM withdrawals w JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.user_id=$1 ORDER BY w.created_at DESC LIMIT 5`, [userId])).rows;
  return { rejected, payments, withdrawals };
}

// ---------- live chat: one persistent thread per user, works even when no admin is online ----------
const ADMIN_ONLINE_WINDOW = "interval '3 minutes'";
async function adminsOnline() {
  return (await db.query(`SELECT count(*) n FROM admin_users WHERE active AND last_seen_at > now() - ${ADMIN_ONLINE_WINDOW}`)).rows[0].n > 0;
}
async function chatThread(userId, c = db) {
  const t = (await c.query(`SELECT * FROM support_tickets WHERE user_id=$1 AND category='chat' AND status<>'closed' ORDER BY created_at DESC LIMIT 1`, [userId])).rows[0];
  if (t) return t;
  return (await c.query(`INSERT INTO support_tickets(ticket_code,user_id,category,subject) VALUES ($1,$2,'chat','Live chat') RETURNING *`, [ids.ticketId(), userId])).rows[0];
}
async function chatMessages(userId) {
  const t = await chatThread(userId);
  const messages = (await db.query('SELECT id,sender,body,source,created_at FROM support_messages WHERE ticket_id=$1 AND NOT internal ORDER BY created_at DESC LIMIT 100', [t.id])).rows.reverse();
  await db.query(`UPDATE support_messages SET read_by_user=true WHERE ticket_id=$1 AND sender='admin' AND NOT internal`, [t.id]);
  return { ticket_code: t.ticket_code, admin_online: await adminsOnline(), messages };
}
/** Saves the message. If nobody is online the user is told so (at most once per 30 minutes) and gets the reply as a notification later. */
async function chatSend(userId, body, source = 'web') {
  body = String(body || '').trim().slice(0, 4000);
  if (!body) throw new AppError('Message is empty');
  const t = await chatThread(userId);
  await db.query(`INSERT INTO support_messages(ticket_id,sender,body,source,read_by_user) VALUES ($1,'user',$2,$3,true)`, [t.id, body, source]);
  await db.query(`UPDATE support_tickets SET status=CASE WHEN status IN ('waiting_user','resolved') THEN 'open' ELSE status END, updated_at=now() WHERE id=$1`, [t.id]);
  realtime.toAdmins('ticket:message', { id: t.id });
  const online = await adminsOnline();
  let autoReply = null;
  if (!online) {
    const recent = (await db.query(`SELECT 1 FROM support_messages WHERE ticket_id=$1 AND source='auto' AND created_at > now() - interval '30 minutes'`, [t.id])).rowCount;
    if (!recent) {
      autoReply = 'Our support team is offline right now. Your message is saved and an admin will reply here as soon as they are back. You will get a notification when they do.';
      await db.query(`INSERT INTO support_messages(ticket_id,sender,body,source,read_by_user) VALUES ($1,'admin',$2,'auto',true)`, [t.id, autoReply]);
    }
  }
  realtime.toUser(userId, 'ticket:update', { id: t.id });
  return { ticket_code: t.ticket_code, admin_online: online, auto_reply: autoReply };
}

module.exports = { chatThread, chatMessages, chatSend, adminsOnline, CATEGORIES, createTicket, listTickets, getTicket, userReply, adminReply, setTicketStatus, assign, context };
