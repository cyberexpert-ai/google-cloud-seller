const { query } = require('../db');
const { AppError } = require('../errors');
const notify = require('./notify');
const audit = require('./audit');
const { sleep } = require('./util');
const v = require('../validators');

function cleanButtons(buttons) {
  return (Array.isArray(buttons) ? buttons : []).slice(0, 6)
    .map((b) => ({ text: v.text(b.text).slice(0, 40), url: v.text(b.url) }))
    .filter((b) => b.text && /^https?:\/\//.test(b.url));
}

async function create({ adminTg, kind, targetUserId = null, contentType = 'text', text = '', mediaRef = null, buttons = [] }) {
  if (!['all', 'individual'].includes(kind)) throw new AppError('Invalid broadcast type');
  if (!['text', 'photo', 'video', 'document'].includes(contentType)) throw new AppError('Invalid content type');
  text = String(text || '').trim();
  if (contentType === 'text' && !text) throw new AppError('Message text is required');
  if (contentType !== 'text' && !mediaRef) throw new AppError('Media is required');
  if (text.length > (contentType === 'text' ? 4000 : 1000)) throw new AppError('Message is too long');
  if (kind === 'individual' && !targetUserId) throw new AppError('Choose a user');
  const { rows: [b] } = await query(
    `INSERT INTO broadcasts(created_by, kind, target_user_id, content_type, text, media_ref, buttons) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [String(adminTg), kind, targetUserId, contentType, text, mediaRef, JSON.stringify(cleanButtons(buttons))]);
  return b;
}

async function recipients(b) {
  if (b.kind === 'individual') return (await query('SELECT id, telegram_id, notify_prefs FROM users WHERE id=$1', [b.target_user_id])).rows;
  return (await query("SELECT id, telegram_id, notify_prefs FROM users WHERE status <> 'banned' AND bot_blocked = false")).rows;
}
const preview = async (id) => {
  const { rows: [b] } = await query('SELECT * FROM broadcasts WHERE id=$1', [id]);
  if (!b) throw new AppError('Broadcast not found', 404);
  return { broadcast: b, recipients: (await recipients(b)).length };
};

async function sendOne(tgId, b) {
  const tg = notify.getTelegram();
  const extra = {};
  if (b.buttons?.length) extra.reply_markup = { inline_keyboard: b.buttons.map((x) => [{ text: x.text, url: x.url }]) };
  if (b.content_type === 'text') return tg.sendMessage(tgId, b.text, { ...extra, disable_web_page_preview: true });
  const cap = { caption: b.text || undefined, ...extra };
  if (b.content_type === 'photo') return tg.sendPhoto(tgId, b.media_ref, cap);
  if (b.content_type === 'video') return tg.sendVideo(tgId, b.media_ref, cap);
  return tg.sendDocument(tgId, b.media_ref, cap);
}

async function start(id, adminTg) {
  const { rows: [b] } = await query("UPDATE broadcasts SET status='sending' WHERE id=$1 AND status='draft' RETURNING *", [id]);
  if (!b) throw new AppError('This broadcast was already sent or cancelled', 409);
  const list = await recipients(b);
  await query('UPDATE broadcasts SET total=$2 WHERE id=$1', [id, list.length]);
  await audit.log(null, { adminTg, action: 'broadcast_start', targetType: 'broadcast', targetId: id, details: { kind: b.kind, total: list.length } });
  run(b, list, adminTg).catch((e) => console.error('[broadcast]', e));
  return { id, total: list.length };
}

async function run(b, list, adminTg) {
  let sent = 0, failed = 0, blocked = 0, skipped = 0;
  for (const u of list) {
    if (b.kind === 'all' && u.notify_prefs?.announcements === false) { skipped++; continue; }
    try {
      await sendOne(u.telegram_id, b);
      sent++;
    } catch (e) {
      const code = e.response?.error_code;
      if (code === 403) { blocked++; await query('UPDATE users SET bot_blocked=true WHERE id=$1', [u.id]); }
      else if (code === 429) { await sleep((e.response?.parameters?.retry_after || 3) * 1000); try { await sendOne(u.telegram_id, b); sent++; } catch { failed++; } }
      else failed++;
    }
    if ((sent + failed + blocked + skipped) % 20 === 0) await query('UPDATE broadcasts SET sent=$2, failed=$3, blocked=$4, skipped=$5 WHERE id=$1', [b.id, sent, failed, blocked, skipped]);
    await sleep(45); // stays under Telegram's ~30 messages/second limit
  }
  await query("UPDATE broadcasts SET status='completed', sent=$2, failed=$3, blocked=$4, skipped=$5 WHERE id=$1", [b.id, sent, failed, blocked, skipped]);
  await notify.admin('Broadcast finished', [`Recipients: ${list.length}`, `Sent: ${sent}`, `Failed: ${failed}`, `Blocked: ${blocked}`, `Skipped (opted out): ${skipped}`]);
}

const cancel = (id) => query("UPDATE broadcasts SET status='cancelled' WHERE id=$1 AND status='draft'", [id]);
const list = async () => (await query('SELECT id, kind, content_type, left(text,80) AS text, status, total, sent, failed, blocked, skipped, created_at FROM broadcasts ORDER BY created_at DESC LIMIT 30')).rows;
const markInterrupted = () => query("UPDATE broadcasts SET status='interrupted' WHERE status='sending'");

module.exports = { create, preview, start, cancel, list, markInterrupted, cleanButtons };
