'use strict';
// Public live chat: works for guests (cookie token) and logged-in users. Humans reply from the admin panel.
const crypto = require('crypto');
const db = require('../db');
const realtime = require('./realtime');
const { AppError } = require('./wallet');

const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const DEFAULTS = {
  livechat_enabled: true,
  livechat_welcome: 'Hi! Thanks for contacting support. An agent will reply here shortly. You can keep browsing; this chat stays open in this browser.',
  livechat_offline: 'Our team replies as fast as possible, usually within a few hours.',
  support_whatsapp: '',
  whatsapp_listing_number: '',
};
async function settings() {
  const o = {}; for (const [k, v] of Object.entries(DEFAULTS)) o[k] = await db.getSetting(k, v); return o;
}
async function saveSettings(b) {
  const wa = String(b.support_whatsapp || '').replace(/[^\d]/g, '').slice(0, 15);
  if (b.support_whatsapp && wa.length < 8) throw new AppError('WhatsApp number must be digits with country code, for example 919876543210', 400);
  await db.setSetting('livechat_enabled', b.livechat_enabled !== false && b.livechat_enabled !== 'false');
  await db.setSetting('livechat_welcome', String(b.livechat_welcome || DEFAULTS.livechat_welcome).slice(0, 400));
  await db.setSetting('livechat_offline', String(b.livechat_offline || DEFAULTS.livechat_offline).slice(0, 300));
  await db.setSetting('support_whatsapp', wa);
  const wl = String(b.whatsapp_listing_number || '').replace(/[^\d]/g, '').slice(0, 15);
  if (b.whatsapp_listing_number && wl.length < 8) throw new AppError('Listing WhatsApp number must be digits with country code, for example 919876543210', 400);
  await db.setSetting('whatsapp_listing_number', wl);
  return settings();
}
async function publicState() {
  const s = await settings();
  return { enabled: s.livechat_enabled !== false, offline: s.livechat_offline, whatsapp: s.support_whatsapp ? `https://wa.me/${s.support_whatsapp}` : null };
}
const msgShape = (m) => ({ id: Number(m.id), sender: m.sender, body: m.body, at: m.created_at });

/** Finds the caller's open chat (by user id, else by guest token). */
async function findChat({ userId, token }) {
  if (userId) { const r = (await db.query(`SELECT * FROM live_chats WHERE user_id=$1 AND status='open' ORDER BY id DESC LIMIT 1`, [userId])).rows[0]; if (r) return r; }
  if (token) { const r = (await db.query(`SELECT * FROM live_chats WHERE guest_token_hash=$1 AND status='open'`, [hash(token)])).rows[0]; if (r) return r; }
  return null;
}
async function messages(chatId, after = 0) {
  return (await db.query('SELECT * FROM live_chat_messages WHERE chat_id=$1 AND id>$2 ORDER BY id LIMIT 200', [chatId, after])).rows.map(msgShape);
}
async function state({ userId, token, after = 0 }) {
  const pub = await publicState(); const chat = await findChat({ userId, token });
  if (!chat) return { ...pub, chat: null, messages: [] };
  if (!after) await db.query('UPDATE live_chats SET unread_user=0 WHERE id=$1', [chat.id]);
  const m = await messages(chat.id, after); if (after && m.length) await db.query('UPDATE live_chats SET unread_user=0 WHERE id=$1', [chat.id]);
  return { ...pub, chat: { id: Number(chat.id), status: chat.status }, messages: m };
}
/** Returns { token (only when a new guest chat was created), messages } */
async function send({ userId, token, ipHash, body, name, contact }) {
  const text = String(body || '').trim().slice(0, 1000); if (!text) throw new AppError('Type a message first', 400);
  if ((await settings()).livechat_enabled === false) throw new AppError('Live chat is switched off right now', 503);
  let chat = await findChat({ userId, token }); let newToken = null;
  if (!chat) {
    if (!userId) newToken = crypto.randomBytes(24).toString('base64url');
    const nm = String(name || '').trim().slice(0, 60) || null; const ct = String(contact || '').trim().slice(0, 120) || null;
    chat = (await db.query(`INSERT INTO live_chats(user_id,guest_token_hash,guest_name,guest_contact,ip_hash) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [userId || null, newToken ? hash(newToken) : null, nm, ct, ipHash || null])).rows[0];
    const welcome = (await settings()).livechat_welcome;
    await db.query(`INSERT INTO live_chat_messages(chat_id,sender,body) VALUES ($1,'user',$2)`, [chat.id, text]);
    await db.query(`INSERT INTO live_chat_messages(chat_id,sender,body) VALUES ($1,'system',$2)`, [chat.id, welcome]);
  } else {
    const recent = Number((await db.query(`SELECT count(*) FROM live_chat_messages WHERE chat_id=$1 AND sender='user' AND created_at > now() - interval '1 minute'`, [chat.id])).rows[0].count);
    if (recent >= 12) throw new AppError('You are sending messages too quickly. Please wait a moment.', 429);
    await db.query(`INSERT INTO live_chat_messages(chat_id,sender,body) VALUES ($1,'user',$2)`, [chat.id, text]);
  }
  await db.query('UPDATE live_chats SET unread_admin=unread_admin+1, last_message_at=now() WHERE id=$1', [chat.id]);
  realtime.toAdmins('livechat', { chat_id: Number(chat.id), preview: text.slice(0, 80) });
  return { token: newToken, chatId: Number(chat.id), messages: await messages(chat.id) };
}
async function close({ userId, token }) {
  const chat = await findChat({ userId, token }); if (!chat) return false;
  await db.query(`UPDATE live_chats SET status='closed', closed_at=now() WHERE id=$1`, [chat.id]);
  await db.query(`INSERT INTO live_chat_messages(chat_id,sender,body) VALUES ($1,'system','Chat closed. Start a new message any time.')`, [chat.id]);
  return true;
}

// ---- admin ----
async function adminList(status = 'open', page = 1) {
  const st = status === 'closed' ? 'closed' : 'open';
  return (await db.query(
    `SELECT c.id,c.status,c.guest_name,c.guest_contact,c.unread_admin,c.tags,c.last_message_at,c.created_at,u.full_name,u.email,
            (SELECT body FROM live_chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) last_body
       FROM live_chats c LEFT JOIN users u ON u.id=c.user_id WHERE c.status=$1 ORDER BY c.last_message_at DESC LIMIT 50 OFFSET $2`, [st, (Math.max(1, +page || 1) - 1) * 50])).rows;
}
async function adminGet(id) {
  const c = (await db.query(`SELECT c.*,u.full_name,u.email FROM live_chats c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=$1`, [id])).rows[0];
  if (!c) throw new AppError('Chat not found', 404);
  await db.query('UPDATE live_chats SET unread_admin=0 WHERE id=$1', [id]);
  return { chat: { id: Number(c.id), status: c.status, who: c.full_name || c.guest_name || 'Guest', email: c.email || null, contact: c.guest_contact, tags: c.tags || '', note: c.admin_note || '', created_at: c.created_at }, messages: await messages(id) };
}
async function adminReply(id, body) {
  const text = String(body || '').trim().slice(0, 2000); if (!text) throw new AppError('Type a reply first', 400);
  const c = (await db.query('SELECT * FROM live_chats WHERE id=$1', [id])).rows[0]; if (!c) throw new AppError('Chat not found', 404);
  if (c.status !== 'open') await db.query(`UPDATE live_chats SET status='open', closed_at=NULL WHERE id=$1`, [id]);
  await db.query(`INSERT INTO live_chat_messages(chat_id,sender,body) VALUES ($1,'admin',$2)`, [id, text]);
  await db.query('UPDATE live_chats SET unread_user=unread_user+1, last_message_at=now() WHERE id=$1', [id]);
  if (c.user_id) { try { await require('./notify').notify(c.user_id, 'support', 'New reply from support', text.slice(0, 160), { dedupeKey: `lc:${id}:${Date.now()}` }); } catch { /* the chat itself is the source of truth */ } }
  return true;
}
async function adminSetStatus(id, status) {
  const r = await db.query(`UPDATE live_chats SET status=$2, closed_at=CASE WHEN $2='closed' THEN now() ELSE NULL END WHERE id=$1`, [id, status === 'closed' ? 'closed' : 'open']);
  if (!r.rowCount) throw new AppError('Chat not found', 404); return true;
}
async function adminDelete(id) { return (await db.query('DELETE FROM live_chats WHERE id=$1', [id])).rowCount > 0; }
module.exports = { settings, saveSettings, publicState, state, send, close, adminList, adminGet, adminReply, adminSetStatus, adminDelete, hash };
