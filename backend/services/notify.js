'use strict';
const db = require('../db');
const tg = require('./telegram');
const realtime = require('./realtime');

/**
 * Create a notification once (dedupeKey) and queue its delivery job.
 * Never reports a Telegram send as successful unless Telegram accepted it.
 */
async function notify(userId, type, title, body, { bot = 'seller', dedupeKey = null, q = db.pool } = {}) {
  const ins = await q.query(
    `INSERT INTO notifications(user_id,type,title,body,channel_bot,dedupe_key)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id, dedupe_key) DO NOTHING RETURNING id`,
    [userId, type, title, body, bot, dedupeKey]);
  if (!ins.rowCount) return null; // duplicate
  const id = ins.rows[0].id;
  await q.query(`INSERT INTO background_jobs(type,payload) VALUES ('deliver_notification',$1)`, [JSON.stringify({ id })]);
  return id;
}

// Idempotent per channel: retries after a Telegram failure do not re-push to the website or re-queue the email.
async function deliver(id) {
  const n = (await db.query(
    `SELECT n.*, u.email, t.telegram_id,
            COALESCE(p.website,true) pw, COALESCE(p.telegram,true) pt, COALESCE(p.email,true) pe
       FROM notifications n JOIN users u ON u.id=n.user_id
       LEFT JOIN telegram_accounts t ON t.user_id=n.user_id
       LEFT JOIN notification_preferences p ON p.user_id=n.user_id WHERE n.id=$1`, [id])).rows[0];
  if (!n) return;
  if (n.pw && !n.web_pushed) {
    realtime.toUser(n.user_id, 'notification', { id: n.id, type: n.type, title: n.title, body: n.body });
    await db.query('UPDATE notifications SET web_pushed=true WHERE id=$1', [id]);
  }
  if (n.pe && !n.email_queued) {
    await db.query(`INSERT INTO background_jobs(type,payload) VALUES ('send_email',$1)`,
      [JSON.stringify({ userId: n.user_id, to: n.email, subject: n.title, text: n.body || n.title })]);
    await db.query('UPDATE notifications SET email_queued=true WHERE id=$1', [id]);
  }
  if (n.pt && n.telegram_id && !n.telegram_sent) {
    try {
      await tg.sendMessage(n.channel_bot, n.telegram_id, `<b>${tg.esc(n.title)}</b>\n${tg.esc(n.body || '')}`);
      await db.query('UPDATE notifications SET telegram_sent=true, telegram_error=NULL WHERE id=$1', [id]);
    } catch (e) {
      await db.query('UPDATE notifications SET telegram_error=$2 WHERE id=$1', [id, e.message]);
      throw e; // job runner retries with backoff, then marks the job failed
    }
  }
  // WhatsApp (only when configured and the user linked a number); a failure here never blocks the other channels.
  try {
    const wa = require('./whatsapp');
    if (!n.whatsapp_sent && n.pt !== false && await wa.enabled()) {
      const l = (await db.query('SELECT wa_id FROM whatsapp_links WHERE user_id=$1', [n.user_id])).rows[0];
      if (l) { const r = await wa.sendText(l.wa_id, `*${n.title}*\n${n.body || ''}`); if (r.ok) await db.query('UPDATE notifications SET whatsapp_sent=true WHERE id=$1', [id]); }
    }
  } catch (e) { console.error('[whatsapp] notification not sent:', e.message); }
}

module.exports = { notify, deliver };
