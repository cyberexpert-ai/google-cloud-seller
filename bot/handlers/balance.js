const { MENU, Markup, cancelRow, pager } = require('../keyboards');
const { setState, getState, clear, show, fail, ack, HTML } = require('../state');
const wallet = require('../../backend/services/wallet');
const settings = require('../../backend/services/settings');
const { AppError } = require('../../backend/errors');
const { money, fmtDate, esc } = require('../../backend/services/util');
const { TXN, TXN_STATUS } = require('../../backend/services/labels');
const v = require('../../backend/validators');

const FIELDS = {
  bank: [['holder_name', 'Send the account holder name.'], ['bank_name', 'Send the bank name.'], ['account_number', 'Send the account number (9-18 digits). Your message will be deleted from the chat after it is read.'], ['ifsc', 'Send the IFSC code (example: SBIN0001234).']],
  upi: [['upi_id', 'Send your UPI ID (example: name@bank). Your message will be deleted from the chat after it is read.'], ['holder_name', 'Send the account holder name.']],
};
const SENSITIVE = ['account_number', 'upi_id', 'ifsc'];

async function showBalance(ctx) {
  const w = await wallet.getWallet(ctx.state.user.id);
  const text = `<b>Your Wallet</b>\n\nTotal Earnings: ${money(w.total_earnings)}\nAvailable Balance: <b>${money(w.available)}</b>\nHold Balance: ${money(w.hold)}\nWithdrawn Balance: ${money(w.withdrawn)}\nPending Withdrawals: ${money(w.pending_withdrawals)}\nLifetime Earnings: ${money(w.lifetime_earnings)}`;
  return show(ctx, text, Markup.inlineKeyboard([[Markup.button.callback('Payout', 'bal:payout')], [Markup.button.callback('Balance History', 'bal:hist:1')]]));
}

async function history(ctx, page) {
  const r = await wallet.listTransactions(ctx.state.user.id, { page, pageSize: 5 });
  const rows = r.items.map((t) => `<b>${t.txn_code}</b> | ${TXN[t.type]}\n${t.direction === 'credit' ? '+' : '-'}${money(t.amount)} | ${TXN_STATUS[t.status]} | ${fmtDate(t.created_at).slice(0, 10)}\n${esc(t.description)}`);
  const kb = [pager('bal:hist', page, r.total, 5), [Markup.button.callback('Back', 'bal:home')]].filter((x) => x.length);
  return show(ctx, `<b>Balance History</b>\n\n${rows.join('\n\n') || 'No transactions yet.'}`, Markup.inlineKeyboard(kb));
}

async function payoutStart(ctx) {
  const st = await settings.getAll();
  const methods = await wallet.listPayoutMethods(ctx.state.user.id);
  const text = `<b>Payout</b>\n\nMinimum: ${money(st.min_withdrawal)} | Maximum: ${money(st.max_withdrawal)}\nProcessing fee: ${money(st.withdrawal_fee_flat)}${Number(st.withdrawal_fee_percent) ? ` + ${st.withdrawal_fee_percent}%` : ''}\nProcessing time: ${esc(st.withdrawal_processing_time)}\n\nChoose a payout method:`;
  return show(ctx, text, Markup.inlineKeyboard([
    ...methods.slice(0, 5).map((m) => [Markup.button.callback(`Use ${m.mask}`.slice(0, 60), `pay:use:${m.id}`)]),
    [Markup.button.callback('New Bank Account', 'pay:new:bank'), Markup.button.callback('New UPI', 'pay:new:upi')],
    [Markup.button.callback('Back', 'bal:home')],
  ]));
}

async function askField(ctx, st) {
  const [, prompt] = FIELDS[st.method][st.i];
  return ctx.reply(`<b>${st.method === 'bank' ? 'Bank account' : 'UPI'} - field ${st.i + 1}/${FIELDS[st.method].length}</b>\n\n${prompt}`, { ...HTML, ...Markup.inlineKeyboard([cancelRow()]) });
}
const askAmount = async (ctx, mask) => {
  const w = await wallet.getWallet(ctx.state.user.id);
  return ctx.reply(`Payout to ${mask}\nAvailable: ${money(w.available)}\n\nEnter the amount to withdraw:`, Markup.inlineKeyboard([cancelRow()]));
};

async function handlePayout(ctx, st) {
  const m = ctx.message;
  const txt = (m.text || '').trim();
  if (!txt) return ctx.reply('Please send text.');
  try {
    if (st.step === 'field') {
      const [key] = FIELDS[st.method][st.i];
      st.data = st.data || {};
      st.data[key] = txt;
      if (SENSITIVE.includes(key)) await ctx.deleteMessage().catch(() => {});
      if (st.i + 1 < FIELDS[st.method].length) { st.i += 1; await setState(ctx, st); return askField(ctx, st); }
      const pm = await wallet.savePayoutMethod(ctx.state.user.id, { method: st.method, ...st.data });
      await setState(ctx, { flow: 'payout', step: 'amount', pm: pm.id, mask: pm.mask });
      return askAmount(ctx, pm.mask);
    }
    if (st.step === 'amount') {
      const amount = v.money(txt.replace(/[₹,\s]/g, ''));
      if (!amount) return ctx.reply('Enter a valid amount, for example 500.');
      const s = await settings.getAll();
      if (amount < Number(s.min_withdrawal)) return ctx.reply(`Minimum withdrawal is ${money(s.min_withdrawal)}.`);
      if (amount > Number(s.max_withdrawal)) return ctx.reply(`Maximum withdrawal is ${money(s.max_withdrawal)}.`);
      const w = await wallet.getWallet(ctx.state.user.id);
      if (amount > w.available) return ctx.reply(`Insufficient available balance (${money(w.available)}).`);
      const fee = wallet.feeFor(amount, s);
      if (fee >= amount) return ctx.reply('That amount is too small to cover the processing fee.');
      await setState(ctx, { ...st, step: 'confirm', amount });
      return ctx.reply(`<b>Confirm withdrawal</b>\n\nTo: ${esc(st.mask)}\nAmount: ${money(amount)}\nFee: ${money(fee)}\nYou receive: <b>${money(amount - fee)}</b>\nProcessing time: ${esc(s.withdrawal_processing_time)}`, { ...HTML, ...Markup.inlineKeyboard([[Markup.button.callback('Confirm Withdrawal', 'pay:confirm')], cancelRow()]) });
    }
    return ctx.reply('Please use the buttons above, or /cancel.');
  } catch (e) { return fail(ctx, e); }
}

module.exports = (bot) => {
  bot.hears(MENU.balance, async (ctx) => { await clear(ctx); await showBalance(ctx).catch((e) => fail(ctx, e)); });
  bot.action('bal:home', async (ctx) => { await ack(ctx); await showBalance(ctx).catch((e) => fail(ctx, e)); });
  bot.action(/^bal:hist:(\d+)$/, async (ctx) => { await ack(ctx); await history(ctx, Number(ctx.match[1])).catch((e) => fail(ctx, e)); });
  bot.action('bal:payout', async (ctx) => { await ack(ctx); await payoutStart(ctx).catch((e) => fail(ctx, e)); });
  bot.action(/^pay:new:(bank|upi)$/, async (ctx) => {
    await ack(ctx);
    const st = { flow: 'payout', step: 'field', method: ctx.match[1], i: 0, data: {} };
    await setState(ctx, st);
    return askField(ctx, st);
  });
  bot.action(/^pay:use:([0-9a-f-]{36})$/, async (ctx) => {
    await ack(ctx);
    const pm = (await wallet.listPayoutMethods(ctx.state.user.id)).find((m) => m.id === ctx.match[1]);
    if (!pm) return ctx.reply('Payout method not found.');
    await setState(ctx, { flow: 'payout', step: 'amount', pm: pm.id, mask: pm.mask });
    return askAmount(ctx, pm.mask);
  });
  bot.action('pay:confirm', async (ctx) => {
    const st = getState(ctx);
    if (st.flow !== 'payout' || st.step !== 'confirm') return ack(ctx, 'This request was already handled');
    await clear(ctx); // clearing first makes a double tap harmless; DB locks protect the balance either way
    await ack(ctx, 'Submitting...');
    try {
      const w = await wallet.requestWithdrawal({ userId: ctx.state.user.id, amount: st.amount, payoutMethodId: st.pm });
      await ctx.editMessageText(`Withdrawal request submitted.\n\nAmount: ${money(w.amount)}\nYou receive: ${money(w.net_amount)}\nStatus: Pending\n\nYou will be notified when it is processed.`).catch(() => {});
    } catch (e) { await fail(ctx, e); }
  });
};
module.exports.handlePayout = handlePayout;
