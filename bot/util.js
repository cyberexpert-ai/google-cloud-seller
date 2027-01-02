'use strict';
// Shared bot helpers: brand-name rewriting, feature switches, safe URL buttons, command menu.
const config = require('../config');
const brand = require('../backend/services/brand');
const features = require('../backend/services/features');

const DISABLED = 'This feature is currently turned off by the admin.';

/** Every outgoing text/caption gets the configured site name instead of the built-in one. */
function wrapBranding(bot) {
  const api = bot.telegram;
  const orig = api.callApi.bind(api);
  const methods = new Set(['sendMessage', 'editMessageText', 'sendPhoto', 'sendVideo', 'sendDocument', 'editMessageCaption']);
  api.callApi = async (method, payload, ...rest) => {
    const keep = !!(payload && payload._keep); if (payload && '_keep' in payload) delete payload._keep;
    if (payload && methods.has(method)) {
      try {
        const b = await brand.get();
        for (const k of ['text', 'caption']) if (typeof payload[k] === 'string') payload[k] = brand.apply(payload[k], b.name);
      } catch { /* never block a message because of branding */ }
    }
    const res = await orig(method, payload, ...rest);
    if (!keep && res && res.message_id && payload && payload.chat_id && SENDERS.has(method)) track(payload.chat_id, res.message_id);
    return res;
  };
}

// ---- tidy chat: remember what the bot sent so it can be removed when the user opens another menu ----
const SENDERS = new Set(['sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument']);
const sent = new Map(); // chatId -> [message ids]
function track(chatId, id) { const k = String(chatId); const a = sent.get(k) || []; a.push(id); if (a.length > 40) a.shift(); sent.set(k, a); }
/** Delete the bot's earlier messages (and optionally the user's command) in this chat. Errors (too old, already gone) are ignored. */
async function tidy(ctx, { userMessage = true } = {}) {
  try {
    const chatId = ctx.chat && ctx.chat.id; if (!chatId) return;
    const ids = sent.get(String(chatId)) || []; sent.set(String(chatId), []);
    if (userMessage && ctx.message && ctx.message.message_id) ids.push(ctx.message.message_id);
    await Promise.all(ids.map((id) => ctx.telegram.deleteMessage(chatId, id).catch(() => {})));
  } catch { /* cosmetic only */ }
}

/** Call FIRST in createBot so every incoming update is logged (shows in Render logs whether Telegram reaches the bot). */
function logUpdates(bot, name) {
  bot.use(async (ctx, next) => {
    console.log(`[${name}] update ${ctx.updateType}${ctx.message && ctx.message.text ? ' "' + ctx.message.text.slice(0, 30) + '"' : ''} from ${ctx.from && ctx.from.id}`);
    return next();
  });
}

/** Telegram only accepts https:// links on buttons. */
const canButtonUrl = (u) => /^https:\/\/[^\s/]+/i.test(String(u || ''));
const appUrl = (hash = '') => `${config.websiteUrl}/app${hash}`;

const guard = (key, fn) => async (ctx, next) => {
  if (!(await features.isEnabled(key))) return ctx.reply(DISABLED);
  return fn(ctx, next);
};

const COMMAND_FEATURES = { sell: 'sell', listings: 'mylistings', balance: 'balance', withdraw: 'payout', giftcards: 'giftcards', referrals: 'referrals', giveaways: 'giveaways', leaderboard: 'leaderboard', notifications: 'notifications', support: 'support', profile: 'profile' };
async function publishCommands(bot, all) {
  const f = await features.getFeatures();
  const list = all.filter((c) => !COMMAND_FEATURES[c.command] || f[COMMAND_FEATURES[c.command]] !== false);
  await bot.telegram.setMyCommands(list);
}
function keepCommandsFresh(bot, all) {
  publishCommands(bot, all).catch((e) => console.error('[bot] setMyCommands failed:', e.message));
  const t = setInterval(() => publishCommands(bot, all).catch(() => {}), 5 * 60 * 1000); t.unref();
}

/** Send the site logo (set by the admin) as a picture. Telegram shows only PNG/JPEG/WEBP, so an SVG logo falls back to /assets/logo-512.png.
 *  (Telegram does not let a bot's own profile picture be changed through the API: set that once in @BotFather -> /setuserpic.) */
async function sendLogo(ctx, caption) {
  try {
    const b = await brand.get();
    const file = /\.(png|jpe?g|webp)$/i.test(b.logo) ? b.logo : '/assets/logo-512.png';
    if (!/^https:\/\//.test(config.websiteUrl)) return false;
    await ctx.replyWithPhoto(`${config.websiteUrl}${file}`, caption ? { caption } : undefined);
    return true;
  } catch { return false; } // the welcome text is still sent
}

module.exports = { tidy, track, sendLogo, logUpdates, DISABLED, wrapBranding, canButtonUrl, appUrl, guard, keepCommandsFresh, COMMAND_FEATURES };
