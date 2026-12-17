const { MENU, Markup, pager } = require('../keyboards');
const { clear, show, ack, HTML, fail } = require('../state');
const listings = require('../../backend/services/listings');
const { LISTING } = require('../../backend/services/labels');
const { esc, money, fmtDate } = require('../../backend/services/util');

const FILTERS = ['all', 'pending', 'approved', 'rejected', 'paid'];
const PAGE = 5;

async function list(ctx, filter = 'all', page = 1) {
  const r = await listings.search({ userId: ctx.state.user.id, status: filter, page, pageSize: PAGE });
  const rows = r.items.map((l) => `<b>${l.listing_code}</b> - ${esc(l.project_name)}\n${LISTING[l.status]} | ${l.payment_amount != null ? money(l.payment_amount) : 'amount not set'} | ${fmtDate(l.created_at).slice(0, 10)}`);
  const text = `<b>My Accounts</b> (${filter})\n\n${rows.join('\n\n') || 'No listings found.'}`;
  const kb = [
    FILTERS.map((f) => Markup.button.callback(f === filter ? `[${f[0].toUpperCase() + f.slice(1)}]` : f[0].toUpperCase() + f.slice(1), `acc:${f}:1`)).slice(0, 3),
    FILTERS.map((f) => Markup.button.callback(f === filter ? `[${f[0].toUpperCase() + f.slice(1)}]` : f[0].toUpperCase() + f.slice(1), `acc:${f}:1`)).slice(3),
    ...r.items.map((l) => [Markup.button.callback(`Open ${l.listing_code}`, `lst:${l.id}`)]),
    pager(`acc:${filter}`, page, r.total, PAGE),
  ].filter((x) => x.length);
  return show(ctx, text, Markup.inlineKeyboard(kb));
}

async function detail(ctx, id) {
  const { row: l } = await listings.getOne(id, { userId: ctx.state.user.id });
  const p = listings.present(l);
  const lines = [
    `<b>${p.code}</b>`, `Service: ${esc(p.project_name)} (${esc(p.category)})`, `Submitted: ${fmtDate(p.created_at)}`,
    `Listing type: ${p.type === 'bulk' ? 'Bulk' : 'Single'}`, `Status: ${p.status_label}`,
    `Admin decision: ${p.decision || 'Awaiting review'}`,
    `Payment amount: ${p.payment_amount != null ? money(p.payment_amount) : 'Not set yet'}`,
  ];
  if (p.rejection_reason) lines.push(`Rejection reason: ${esc(p.rejection_reason)}`);
  if (p.info_request) lines.push(`Information requested: ${esc(p.info_request)}`);
  lines.push(`Payment date: ${p.paid_at ? fmtDate(p.paid_at) : '-'}`);
  return show(ctx, lines.join('\n'), Markup.inlineKeyboard([[Markup.button.callback('Back to list', 'acc:all:1')]]));
}

module.exports = (bot) => {
  bot.hears(MENU.accounts, async (ctx) => { await clear(ctx); await list(ctx).catch((e) => fail(ctx, e)); });
  bot.action(/^acc:(\w+):(\d+)$/, async (ctx) => { await ack(ctx); if (!FILTERS.includes(ctx.match[1])) return; await list(ctx, ctx.match[1], Number(ctx.match[2])).catch((e) => fail(ctx, e)); });
  bot.action(/^lst:([0-9a-f-]{36})$/, async (ctx) => { await ack(ctx); await detail(ctx, ctx.match[1]).catch((e) => fail(ctx, e)); });
};
