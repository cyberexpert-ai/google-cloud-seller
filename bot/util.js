'use strict';
// Shared bot helpers: brand-name rewriting, feature switches, safe URL buttons, command menu.
const config = require('../config');
const brand = require('../backend/services/brand');
const features = require('../backend/services/features');

const DISABLED = '🚫 This feature is currently turned off by the admin.';

/** Every outgoing text/caption gets the configured site name instead of the built-in one. */
function wrapBranding(bot) {
  const api = bot.telegram;
  const orig = api.callApi.bind(api);
  const methods = new Set(['sendMessage', 'editMessageText', 'sendPhoto', 'sendVideo', 'sendDocument', 'editMessageCaption']);
  api.callApi = async (method, payload, ...rest) => {
    if (payload && methods.has(method)) {
      try {
        const b = await brand.get();
        for (const k of ['text', 'caption']) if (typeof payload[k] === 'string') payload[k] = brand.apply(payload[k], b.name);
      } catch { /* never block a message because of branding */ }
    }
    return orig(method, payload, ...rest);
  };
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

module.exports = { logUpdates, DISABLED, wrapBranding, canButtonUrl, appUrl, guard, keepCommandsFresh, COMMAND_FEATURES };
