const { getState } = require('../state');
const sell = require('./sell');
const balance = require('./balance');
const help = require('./help');
const adminH = require('./admin');
const { mainMenu } = require('../keyboards');

// Routes free-text / photo / document messages to whichever conversation step the user is in.
module.exports = (bot) => {
  bot.on(['text', 'photo', 'document'], async (ctx) => {
    const st = getState(ctx);
    switch (st.flow) {
      case 'single': return sell.handleSingle(ctx, st);
      case 'bulk': return sell.handleBulk(ctx);
      case 'payout': return balance.handlePayout(ctx, st);
      case 'feedback': return help.handleFeedback(ctx);
      case 'ticket': return help.handleTicket(ctx);
      case 'adm': return adminH.handleAdminFlow(ctx, st);
      default:
        if (ctx.message.text) return ctx.reply('Please choose an option from the menu.', mainMenu());
        return null;
    }
  });
  bot.on('callback_query', (ctx) => ctx.answerCbQuery('This button has expired').catch(() => {}));
};
