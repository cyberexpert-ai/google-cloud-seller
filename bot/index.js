const { Telegraf } = require('telegraf');
const cfg = require('../config');

function createBot(options = {}) {
  const bot = new Telegraf(cfg.botToken, { handlerTimeout: 60000, ...options });
  bot.catch((err, ctx) => {
    console.error('[bot] error for update', ctx?.update?.update_id, err);
    ctx?.reply?.('Something went wrong. Please try again.').catch(() => {});
  });
  bot.use(require('./middleware/user'));
  bot.use(require('./middleware/gate').gate);
  require('./handlers/start')(bot);
  require('./handlers/admin')(bot);
  require('./handlers/sell')(bot);
  require('./handlers/accounts')(bot);
  require('./handlers/balance')(bot);
  require('./handlers/referrals')(bot);
  require('./handlers/help')(bot);
  require('./handlers/flow')(bot); // must be last: catch-all for conversation input
  return bot;
}
module.exports = { createBot };
