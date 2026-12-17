const { MENU, Markup } = require('../keyboards');
const { clear, show, fail, ack } = require('../state');
const referrals = require('../../backend/services/referrals');
const { money, esc } = require('../../backend/services/util');

async function showReferrals(ctx) {
  const s = await referrals.stats(ctx.state.user.id);
  const text = `<b>My Referrals</b>\n\nReferral Code: <code>${s.code}</code>\nTotal Referrals: ${s.total_referrals}\nQualified Referrals: ${s.qualified_referrals}\nPending Referral Rewards: ${money(s.pending_rewards)}\nPaid Referral Rewards: ${money(s.paid_rewards)}\n\n` +
    `Reward per qualified referral: ${money(s.reward_per_referral)}\nA referral qualifies when the invited user has ${s.required_listings} approved listing(s).\n\nYour invite link:\n${s.bot_link}`;
  return show(ctx, text, Markup.inlineKeyboard([[Markup.button.callback('Leaderboard', 'ref:board')]]));
}

module.exports = (bot) => {
  bot.hears(MENU.referrals, async (ctx) => { await clear(ctx); await showReferrals(ctx).catch((e) => fail(ctx, e)); });
  bot.action('ref:board', async (ctx) => {
    await ack(ctx);
    const rows = await referrals.leaderboard(10);
    await show(ctx, `<b>Referral Leaderboard</b>\n\n${rows.map((r) => `${r.rank}. ${esc(r.name)} - ${r.qualified} qualified`).join('\n') || 'No qualified referrals yet.'}`, Markup.inlineKeyboard([[Markup.button.callback('Back', 'ref:home')]])).catch((e) => fail(ctx, e));
  });
  bot.action('ref:home', async (ctx) => { await ack(ctx); await showReferrals(ctx).catch((e) => fail(ctx, e)); });
};
