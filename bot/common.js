'use strict';
const crypto = require('crypto');
const db = require('../backend/db');
const config = require('../config');
const tg = require('../backend/services/telegram');
const { sha256 } = require('../backend/services/crypto');

// Resolve the website user linked to this Telegram account. Never trusts anything but ctx.from.id (set by Telegram).
async function linkedUser(ctx) {
  const r = await db.query(`SELECT u.id,u.full_name,u.email,u.status FROM telegram_accounts t JOIN users u ON u.id=t.user_id WHERE t.telegram_id=$1`, [ctx.from.id]);
  return r.rows[0] || null;
}

// /link CODE — code was generated on the website by a logged-in user.
async function linkWithCode(ctx, code) {
  const row = (await db.query(`UPDATE email_verifications SET used_at=now() WHERE token_hash=$1 AND purpose='telegram_link' AND used_at IS NULL AND expires_at>now() RETURNING user_id`, [sha256(String(code || '').toUpperCase())])).rows[0];
  if (!row) return { ok: false, error: 'Invalid or expired code. Generate a new one in Profile → Connected Telegram Account.' };
  try {
    await db.query('INSERT INTO telegram_accounts(user_id,telegram_id,username,first_name) VALUES ($1,$2,$3,$4)', [row.user_id, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null]);
  } catch (e) {
    if (e.code === '23505') return { ok: false, error: 'This Telegram account or website account is already linked.' };
    throw e;
  }
  return { ok: true };
}

// Returns {ok:true} or {ok:false, missing:[channels], errors:[...]}. Telegram API errors are reported, not swallowed.
async function checkMembership(ctx) {
  if ((await db.getSetting('membership_required', true)) === false) return { ok: true };
  if (String(ctx.from.id) === String(config.superAdminTelegramId)) return { ok: true };
  const channels = (await db.query('SELECT title,chat_id,url FROM mandatory_channels WHERE enabled')).rows;
  const missing = []; const errors = [];
  for (const ch of channels) {
    const r = await tg.isMember(ch.chat_id, ctx.from.id);
    if (r.error) errors.push(`${ch.title}: ${r.error}`);
    if (!r.member) missing.push(ch);
  }
  return missing.length ? { ok: false, missing, errors } : { ok: true };
}

// Starts a Telegraf bot in webhook OR polling mode — never both. Logs enough to diagnose "the bot does not answer".
async function launch(bot, name, app, token, commands = []) {
  if (!token) { console.warn(`[${name}] token not set (check the Render environment variable); bot disabled`); return null; }
  const util = require('./util');
  util.wrapBranding(bot);
  try { const me = await bot.telegram.getMe(); console.log(`[${name}] token OK, bot is @${me.username}`); } catch (e) { console.error(`[${name}] getMe FAILED - the bot token is wrong or revoked: ${e.message}`); return null; }
  if (config.bots.mode === 'webhook') {
    if (!/^https:\/\//.test(config.websiteUrl)) console.error(`[${name}] WEBSITE_URL must be your public https:// address for webhook mode (now: ${config.websiteUrl})`);
    const hookPath = `/telegram/${name}/${crypto.createHash('sha256').update(token).digest('hex').slice(0, 24)}`;
    app.post(hookPath, (req, res, next) => {
      if (config.bots.webhookSecret && req.get('x-telegram-bot-api-secret-token') !== config.bots.webhookSecret) { console.warn(`[${name}] webhook call rejected: secret header mismatch`); return res.sendStatus(403); }
      next();
    }, bot.webhookCallback(hookPath));
    await bot.telegram.deleteWebhook().catch(() => {});
    await bot.telegram.setWebhook(`${config.websiteUrl}${hookPath}`, { secret_token: config.bots.webhookSecret || undefined });
    const info = await bot.telegram.getWebhookInfo().catch(() => ({}));
    console.log(`[${name}] webhook mode -> ${config.websiteUrl}/telegram/${name}/*** pending=${info.pending_update_count} lastError=${info.last_error_message || 'none'}`);
  } else {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    bot.launch().catch((e) => console.error(`[${name}] polling error`, e.message));
    console.log(`[${name}] polling mode`);
  }
  if (commands.length) util.keepCommandsFresh(bot, commands);
  return { stop: (sig) => bot.stop(sig) };
}

module.exports = { linkedUser, linkWithCode, checkMembership, launch };
