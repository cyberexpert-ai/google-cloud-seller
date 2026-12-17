const { query } = require('../db');
const settings = require('./settings');
const notify = require('./notify');
const { AppError } = require('../errors');
const audit = require('./audit');

const FRESH_MS = 10 * 60 * 1000;
const active = async () => (await query('SELECT * FROM mandatory_channels WHERE active ORDER BY position, created_at')).rows;

function describeError(e) {
  const d = e.response?.description || e.message || '';
  if (/chat not found/i.test(d)) return 'Channel not found. Check the channel username/ID.';
  if (/not enough rights|bot is not a member|administrator/i.test(d)) return 'The bot must be an administrator of this channel to verify members.';
  if (/Too Many Requests/i.test(d)) return 'Telegram is busy. Please try again in a few seconds.';
  return 'Could not verify right now. Please try again.';
}

// Live check with Telegram getChatMember. Fails closed: if a channel cannot be verified the user is not let through.
async function status(telegramId) {
  const st = await settings.getAll();
  const chans = await active();
  if (!st.channels_enforced || !chans.length) return { ok: true, enforced: false, channels: [] };
  const tg = notify.getTelegram();
  const out = [];
  for (const ch of chans) {
    const item = { id: ch.id, title: ch.title, url: ch.url, joined: false, error: null };
    try {
      if (!tg) throw new Error('bot not ready');
      const ref = /^-?\d+$/.test(ch.chat_ref) ? Number(ch.chat_ref) : ch.chat_ref;
      const m = await tg.getChatMember(ref, Number(telegramId));
      item.joined = ['creator', 'administrator', 'member'].includes(m.status) || (m.status === 'restricted' && m.is_member === true);
    } catch (e) {
      item.error = describeError(e);
      console.error('[channels] getChatMember failed for', ch.chat_ref, e.message);
    }
    out.push(item);
  }
  return { ok: out.every((c) => c.joined), enforced: true, channels: out };
}

async function check(user, { force = false } = {}) {
  const st = await settings.getAll();
  if (!st.channels_enforced) return { ok: true, enforced: false, channels: [] };
  if (!force && user.channels_verified && user.channels_checked_at && Date.now() - new Date(user.channels_checked_at).getTime() < FRESH_MS) {
    return { ok: true, enforced: true, channels: [], cached: true };
  }
  const s = await status(user.telegram_id);
  await query('UPDATE users SET channels_verified=$2, channels_checked_at=now() WHERE id=$1', [user.id, s.ok]);
  user.channels_verified = s.ok;
  user.channels_checked_at = new Date();
  return s;
}

async function add({ title, chat_ref, url, adminTg }) {
  title = String(title || '').trim().slice(0, 80);
  chat_ref = String(chat_ref || '').trim();
  if (!title) throw new AppError('Channel title is required');
  if (!/^(@[A-Za-z][A-Za-z0-9_]{3,})$|^-?\d{5,}$/.test(chat_ref)) throw new AppError('Channel must be @username or a numeric chat ID like -1001234567890');
  url = String(url || '').trim() || (chat_ref.startsWith('@') ? `https://t.me/${chat_ref.slice(1)}` : '');
  if (!/^https:\/\/t\.me\/.+/.test(url)) throw new AppError('Channel URL must start with https://t.me/');
  try {
    const { rows: [r] } = await query('INSERT INTO mandatory_channels(title, chat_ref, url, position) VALUES($1,$2,$3,(SELECT COALESCE(max(position),0)+1 FROM mandatory_channels)) RETURNING *', [title, chat_ref, url]);
    await audit.log(null, { adminTg, action: 'channel_add', targetType: 'channel', targetId: r.id, details: { title, chat_ref } });
    await query('UPDATE users SET channels_verified=false');
    return r;
  } catch (e) {
    if (e.code === '23505') throw new AppError('This channel is already added', 409);
    throw e;
  }
}
async function update(id, { title, url, active: act, adminTg }) {
  const { rows: [r] } = await query(
    'UPDATE mandatory_channels SET title=COALESCE($2,title), url=COALESCE($3,url), active=COALESCE($4,active) WHERE id=$1 RETURNING *',
    [id, title || null, url || null, typeof act === 'boolean' ? act : null]);
  if (!r) throw new AppError('Channel not found', 404);
  await audit.log(null, { adminTg, action: 'channel_update', targetType: 'channel', targetId: id, details: { title, url, active: act } });
  await query('UPDATE users SET channels_verified=false');
  return r;
}
async function remove(id, adminTg) {
  const { rowCount } = await query('DELETE FROM mandatory_channels WHERE id=$1', [id]);
  if (!rowCount) throw new AppError('Channel not found', 404);
  await audit.log(null, { adminTg, action: 'channel_remove', targetType: 'channel', targetId: id });
}

module.exports = { active, status, check, add, update, remove };
