const { Markup } = require('telegraf');

const MENU = {
  sell: 'Sell Google Cloud Services', accounts: 'My Accounts', balance: 'Balance', referrals: 'My Referrals',
  help: 'Help', manage: 'Manage', website: 'Website', support: 'Contact Support',
};
const mainMenu = () => Markup.keyboard([[MENU.sell], [MENU.accounts, MENU.balance], [MENU.referrals, MENU.help], [MENU.manage, MENU.website], [MENU.support]]).resize();
const cancelRow = (data = 'flow:cancel') => [Markup.button.callback('Cancel', data)];

function pager(prefix, page, total, size) {
  const row = [];
  if (page > 1) row.push(Markup.button.callback('Previous', `${prefix}:${page - 1}`));
  if (page * size < total) row.push(Markup.button.callback('Next', `${prefix}:${page + 1}`));
  return row;
}
module.exports = { MENU, mainMenu, cancelRow, pager, Markup };
