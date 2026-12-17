const users = require('../../backend/services/users');
const admin = require('../../backend/services/admin');
const settings = require('../../backend/services/settings');
const { query } = require('../../backend/db');
const { AppError } = require('../../backend/errors');

module.exports = async (ctx, next) => {
  if (!ctx.from || (ctx.chat && ctx.chat.type !== 'private')) return; // the bot only works in private chats
  ctx.state.isAdmin = await admin.isAdmin(ctx.from.id);
  const m = (ctx.message?.text || '').match(/^\/start\s+ref_([A-Za-z0-9]{4,20})/);
  let user;
  try {
    ({ user } = await users.upsertTelegramUser(ctx.from, { ref: m ? m[1] : null, isAdmin: ctx.state.isAdmin }));
  } catch (e) {
    if (e instanceof AppError) return ctx.reply(e.message);
    throw e;
  }
  ctx.state.user = user;
  if (user.bot_blocked) { await query('UPDATE users SET bot_blocked=false WHERE id=$1', [user.id]); user.bot_blocked = false; }
  const support = await settings.get('support_username');
  if (user.status === 'banned') return ctx.reply(`Your account has been banned. If you think this is a mistake, contact @${support}.`);
  if (user.status === 'suspended' && !ctx.state.isAdmin) return ctx.reply(`Your account is suspended. Please contact @${support}.`);
  if (!ctx.state.isAdmin && (await settings.get('maintenance_mode'))) return ctx.reply('Google Cloud Sell is under maintenance. Please try again shortly.');
  return next();
};
