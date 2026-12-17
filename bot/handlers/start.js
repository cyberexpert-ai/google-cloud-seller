const channels = require('../../backend/services/channels');
const { mainMenu } = require('../keyboards');
const { showGate } = require('../middleware/gate');
const { clear, ack } = require('../state');

const welcome = (ctx) => ctx.reply(
  `Welcome to Google Cloud Sell, ${ctx.from.first_name || 'there'}.\n\nSubmit your Google Cloud service listings, track their review, and withdraw your earnings by bank transfer or UPI.\n\nChoose an option from the menu below.`,
  mainMenu());

module.exports = (bot) => {
  bot.start(async (ctx) => { await clear(ctx); await welcome(ctx); });
  bot.command('cancel', async (ctx) => { await clear(ctx); await ctx.reply('Cancelled.', mainMenu()); });
  bot.action('flow:cancel', async (ctx) => { await clear(ctx); await ack(ctx, 'Cancelled'); await ctx.reply('Cancelled.', mainMenu()); });
  bot.action('verify', async (ctx) => {
    const s = await channels.check(ctx.state.user, { force: true });
    if (!s.ok) return showGate(ctx, s);
    await ack(ctx, 'Membership verified');
    await ctx.editMessageText('Membership verified. You can now use Google Cloud Sell.').catch(() => {});
    await welcome(ctx);
  });
};
