const { query, tx } = require('../db');
const { AppError } = require('../errors');
const notify = require('./notify');
const audit = require('./audit');
const v = require('../validators');

async function createTicket(userId, subject, body) {
  subject = v.text(subject).slice(0, 120);
  body = v.text(body);
  if (subject.length < 3) throw new AppError('Please enter a subject');
  if (body.length < 5 || body.length > 2000) throw new AppError('Message must be 5-2000 characters');
  if (v.containsSecret(body)) throw new AppError('Please do not send passwords, OTP/2FA codes or keys. Support will never ask for them.', 400, 'SECRET');
  const { rows: [{ n }] } = await query("SELECT count(*)::int AS n FROM support_tickets WHERE user_id=$1 AND status<>'closed'", [userId]);
  if (n >= 5) throw new AppError('You already have several open tickets. Please wait for a reply.', 429);
  const t = await tx(async (c) => {
    const { rows: [t0] } = await c.query('INSERT INTO support_tickets(user_id, subject) VALUES($1,$2) RETURNING *', [userId, subject]);
    await c.query("INSERT INTO support_messages(ticket_id, sender, body) VALUES($1,'user',$2)", [t0.id, body]);
    return t0;
  });
  await notify.admin(`New support ticket #${t.ticket_no}`, [`Subject: ${subject}`, body.slice(0, 300), `Reply in the admin panel or send: /reply ${t.ticket_no} your message`]);
  return t;
}

async function listTickets(userId) {
  const { rows } = await query('SELECT id, ticket_no, subject, status, created_at, updated_at FROM support_tickets WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 50', [userId]);
  return rows;
}
async function getTicket(id, userId = null) {
  const { rows: [t] } = await query(
    `SELECT t.*, u.telegram_id, u.username FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=$1 ${userId ? 'AND t.user_id=$2' : ''}`,
    userId ? [id, userId] : [id]);
  if (!t) throw new AppError('Ticket not found', 404);
  const { rows: messages } = await query('SELECT sender, body, created_at FROM support_messages WHERE ticket_id=$1 ORDER BY created_at', [id]);
  return { ...t, messages };
}
async function userReply(ticketId, userId, body) {
  body = v.text(body);
  if (body.length < 2 || body.length > 2000) throw new AppError('Message must be 2-2000 characters');
  if (v.containsSecret(body)) throw new AppError('Please do not send passwords, OTP/2FA codes or keys.', 400, 'SECRET');
  const t = await getTicket(ticketId, userId);
  if (t.status === 'closed') throw new AppError('This ticket is closed. Please open a new one.');
  await query("INSERT INTO support_messages(ticket_id, sender, body) VALUES($1,'user',$2)", [ticketId, body]);
  await query("UPDATE support_tickets SET status='open' WHERE id=$1", [ticketId]);
  await notify.admin(`Reply on ticket #${t.ticket_no}`, [body.slice(0, 300)]);
}
async function adminReply(ticketIdOrNo, body, adminTg, { close = false } = {}) {
  body = v.text(body);
  if (!body) throw new AppError('Reply cannot be empty');
  const { rows: [t] } = await query(`SELECT * FROM support_tickets WHERE ${v.isUuid(ticketIdOrNo) ? 'id' : 'ticket_no'}=$1`, [ticketIdOrNo]);
  if (!t) throw new AppError('Ticket not found', 404);
  await query("INSERT INTO support_messages(ticket_id, sender, body) VALUES($1,'admin',$2)", [t.id, body]);
  await query('UPDATE support_tickets SET status=$2 WHERE id=$1', [t.id, close ? 'closed' : 'answered']);
  await audit.log(null, { adminTg, action: 'ticket_reply', targetType: 'ticket', targetId: t.id, details: { close } });
  await notify.toUser(t.user_id, { type: 'support_reply', title: `Support replied (ticket #${t.ticket_no})`, lines: [body] });
  return t;
}
const listAll = async (status) => (await query(
  `SELECT t.id, t.ticket_no, t.subject, t.status, t.updated_at, u.telegram_id, u.username FROM support_tickets t JOIN users u ON u.id=t.user_id
   ${status ? 'WHERE t.status=$1' : ''} ORDER BY t.updated_at DESC LIMIT 100`, status ? [status] : [])).rows;

module.exports = { createTicket, listTickets, getTicket, userReply, adminReply, listAll };
