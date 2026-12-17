const channels = require('../../backend/services/channels');
const { Markup } = require('telegraf');
const { HTML } = require('../state');
const { esc } = require('../../backend/services/util');

function gateView(s) {
  const lines = (s.channels || []).map((c, i) => `${i + 1}. ${esc(c.title)} - ${c.joined ? 'Joined' : c.error ? 'Could not verify' : 'Not joined'}${c.error ? `\n   <i>${esc(c.error)}</i>` : ''}`);
  const text = `<b>Join our channels to continue</b>\n\nYou must join all the channels below to use Google Cloud Sell.\n\n${lines.join('\n')}\n\nAfter joining, tap <b>Verify Membership</b>.`;
  const kb = Markup.inlineKeyboard([
    ...(s.channels || []).map((c, i) => [Markup.button.url(`Channel ${i + 1}: ${c.title}`.slice(0, 60), c.url)]),
    [Markup.button.callback('Verify Membership', 'verify')],
  ]);
  return { text, kb };
}

async function showGate(ctx, s) {
  const { text, kb } = gateView(s);
  if (ctx.callbackQuery) {
    await ctx.answerCbQuery('Please join all channels first').catch(() => {});
    try { await ctx.editMessageText(text, { ...HTML, ...kb }); return; } catch (e) { if (/not modified/i.test(e.message)) return; }
  }
  await ctx.reply(text, { ...HTML, ...kb });
}

const gate = async (ctx, next) => {
  if (ctx.state.isAdmin) return next();
  if (ctx.callbackQuery?.data === 'verify') return next();
  const s = await channels.check(ctx.state.user);
  if (s.ok) return next();
  return showGate(ctx, s);
};
module.exports = { gate, showGate };
