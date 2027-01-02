'use strict';
// Shared bot helpers: brand-name rewriting, feature switches, safe URL buttons, command menu.
const config = require('../config');
const brand = require('../backend/services/brand');
const features = require('../backend/services/features');
const db = require('../backend/db');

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
    const st = als.getStore();
    if (st && !st.done && payload && payload.chat_id && SENDERS.has(method)) { // first reply of this update: remove the bot's older messages
      st.done = true; const ids = st.old; const k = String(payload.chat_id);
      sent.set(k, (sent.get(k) || []).filter((i) => !ids.includes(i)));
      ids.forEach((id) => { orig('deleteMessage', { chat_id: payload.chat_id, message_id: id }).catch(() => {}); });
    }
    const res = await orig(method, payload, ...rest);
    if (!keep && res && res.message_id && payload && payload.chat_id && SENDERS.has(method)) track(payload.chat_id, res.message_id);
    return res;
  };
}

// ---- tidy chat: remember what the bot sent so it can be removed when the user opens another menu ----
const { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage();
const SENDERS = new Set(['sendMessage', 'sendPhoto', 'sendVideo', 'sendDocument']);
const sent = new Map(); // chatId -> [message ids]
function track(chatId, id) { const k = String(chatId); const a = sent.get(k) || []; a.push(id); if (a.length > 40) a.shift(); sent.set(k, a); }
/** Middleware: remembers which bot messages existed before this update; the first reply of the update deletes them (new reply replaces old). */
function scope(ctx, next) {
  const chatId = ctx.chat && ctx.chat.id; if (!chatId) return next();
  return als.run({ old: (sent.get(String(chatId)) || []).slice(), done: false }, next);
}
/** Delete the bot's earlier messages (and optionally the user's command) in this chat. Errors (too old, already gone) are ignored. */
async function tidy(ctx, { userMessage = true, bot = false } = {}) {
  try {
    const chatId = ctx.chat && ctx.chat.id; if (!chatId) return;
    const ids = bot ? (sent.get(String(chatId)) || []) : []; if (bot) sent.set(String(chatId), []);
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

/** Welcome picture for /start. Uses the admin setting bot_welcome_image_<kind> (a path on this site) or the bundled /assets/welcome-<kind>.png.
 *  (The bot's own profile picture is a different thing: set it once in @BotFather -> /setuserpic.) */
async function sendLogo(ctx, caption, kind = 'seller') {
  try {
    if (!/^https:\/\//.test(config.websiteUrl)) return false;
    const custom = String(await db.getSetting(`bot_welcome_image_${kind}`, '') || '');
    const file = /^\/[\w\-./]+\.(png|jpe?g|webp)$/i.test(custom) ? custom : `/assets/welcome-${kind}.png`;
    await ctx.replyWithPhoto(`${config.websiteUrl}${file}`, caption ? { caption } : undefined);
    return true;
  } catch { return false; } // the welcome text is still sent
}

module.exports = { scope, tidy, track, sendLogo, logUpdates, DISABLED, wrapBranding, canButtonUrl, appUrl, guard, keepCommandsFresh, COMMAND_FEATURES };
