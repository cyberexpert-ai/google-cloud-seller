const { query } = require('../backend/db');
const { AppError } = require('../backend/errors');

const HTML = { parse_mode: 'HTML', disable_web_page_preview: true };
async function setState(ctx, s) {
  ctx.state.user.bot_state = s;
  await query('UPDATE users SET bot_state=$2 WHERE id=$1', [ctx.state.user.id, JSON.stringify(s)]);
}
const getState = (ctx) => ctx.state.user.bot_state || {};
const clear = (ctx) => setState(ctx, {});

// Edit the current message when the update is a button press; otherwise send a new one.
async function show(ctx, text, extra = {}) {
  if (ctx.callbackQuery) {
    try { await ctx.editMessageText(text, { ...HTML, ...extra }); return; } catch (e) { if (/not modified/i.test(e.message)) return; }
  }
  await ctx.reply(text, { ...HTML, ...extra });
}
async function fail(ctx, e) {
  if (e instanceof AppError) return ctx.reply(e.message);
  console.error('[bot]', e);
  return ctx.reply('Something went wrong. Please try again.');
}
const ack = (ctx, t) => ctx.answerCbQuery(t).catch(() => {});

module.exports = { HTML, setState, getState, clear, show, fail, ack };
