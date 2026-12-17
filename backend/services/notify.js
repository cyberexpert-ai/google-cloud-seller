const { query } = require('../db');
const cfg = require('../../config');
const settings = require('./settings');
const { esc } = require('./util');

let tg = null; // Telegraf telegram client, injected by the bot at startup
const setTelegram = (t) => { tg = t; };
const getTelegram = () => tg;

async function raw(chatId, text, extra = {}) {
  if (!tg) return { ok: false, error: 'bot_not_ready' };
  try {
    await tg.sendMessage(chatId, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
    return { ok: true };
  } catch (e) {
    return { ok: false, blocked: e.response?.error_code === 403, error: e.message };
  }
}

// Saves the notification, then delivers it over Telegram unless the user opted out.
async function toUser(userId, { type, pref = 'status', title, lines = [], buttons }) {
  const { rows: [u] } = await query('SELECT telegram_id, notify_prefs FROM users WHERE id=$1', [userId]);
  if (!u) return;
  const { rows: [n] } = await query(
    'INSERT INTO notifications(user_id, type, title, body) VALUES($1,$2,$3,$4) RETURNING id',
    [userId, type, title, lines.join('\n')]
  );
  const st = await settings.getAll();
  if (st.notifications_enabled === false || (u.notify_prefs && u.notify_prefs[pref] === false)) {
    await query("UPDATE notifications SET delivery_status='skipped' WHERE id=$1", [n.id]);
    return;
  }
  const text = `<b>${esc(title)}</b>\n\n${lines.map(esc).join('\n')}`;
  const res = await raw(u.telegram_id, text, buttons ? { reply_markup: { inline_keyboard: buttons } } : {});
  await query('UPDATE notifications SET delivery_status=$2 WHERE id=$1', [n.id, res.ok ? 'sent' : res.blocked ? 'blocked' : 'failed']);
  if (res.blocked) await query('UPDATE users SET bot_blocked=true WHERE id=$1', [userId]);
}

async function admin(title, lines = []) {
  if (!cfg.adminChatId) return;
  await raw(cfg.adminChatId, `<b>${esc(title)}</b>\n\n${lines.map(esc).join('\n')}`);
}

module.exports = { setTelegram, getTelegram, raw, toUser, admin };
