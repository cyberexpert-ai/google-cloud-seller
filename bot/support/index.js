'use strict';
const { Telegraf, Markup } = require('telegraf');
const config = require('../../config');
const db = require('../../backend/db');
const common = require('../common');
const util = require('../util');
const support = require('../../backend/services/support');
const features = require('../../backend/services/features');
const brand = require('../../backend/services/brand');
const { esc } = require('../../backend/services/telegram');

const state = new Map();
const L = { TICKETS: '🎫 My Tickets', NEW: '➕ Create Ticket', CHAT: '💬 Live Chat', LISTING: '📋 Listing Help', PAY: '💳 Payment Issues', WD: '🏧 Withdrawal Issues', ACC: '👤 Account Issues', TXN: '📜 Transactions', HELP: '📖 Help Center', HOME: '🏠 Main Menu', END: '🛑 End Chat' };
const LABELS = new Set(Object.values(L));
const COMMANDS = [{ command: 'start', description: 'Support menu' }, { command: 'tickets', description: 'My tickets' }, { command: 'newticket', description: 'Create a support ticket' }, { command: 'chat', description: 'Live chat with support' }, { command: 'help', description: 'Help center' }, { command: 'cancel', description: 'Cancel / end chat' }];
const CAT_LABEL = { listing: '📋 Listing Problem', payment: '💳 Payment Problem', withdrawal: '🏧 Withdrawal Problem', account: '👤 Account Problem', technical: '🛠 Technical Problem', giftcard: '🎁 Gift Card Problem', other: '❔ Other' };

async function menu(chatOn = false) {
  const f = await features.getFeatures();
  if (chatOn) return Markup.keyboard([[L.END]]).resize();
  const rows = [];
  if (f.support !== false) rows.push([L.TICKETS, L.NEW]);
  if (f.livechat !== false) rows.push([L.CHAT, L.HELP]); else rows.push([L.HELP]);
  if (f.support !== false) rows.push([L.LISTING, L.PAY], [L.WD, L.ACC], [L.TXN, L.HOME]);
  return Markup.keyboard(rows).resize();
}

function createBot() {
  const bot = new Telegraf(config.bots.supportToken);
  util.logUpdates(bot, 'support');

  async function notLinked(ctx) {
    const b = await brand.get();
    const rows = [];
    if (config.bots.sellerUsername) rows.push([Markup.button.url('🤖 Open Seller Bot (auto-link)', `https://t.me/${config.bots.sellerUsername}`)]);
    if (util.canButtonUrl(config.websiteUrl)) rows.push([Markup.button.url('🌐 Create account', util.appUrl('#/register'))]);
    return ctx.reply(`👋 Welcome to ${b.name} Support!\n\nYou need a ${b.name} account to use support. Open the Seller Bot and tap Start — it links your Telegram automatically.`, rows.length ? Markup.inlineKeyboard(rows) : undefined);
  }

  bot.start(async (ctx) => {
    await util.sendLogo(ctx);
    const payload = (ctx.startPayload || '').trim();
    if (payload.startsWith('link_')) {
      const r = await common.linkWithCode(ctx, payload.slice(5));
      return ctx.reply(r.ok ? '✅ Account linked.' : `⚠️ ${r.error}`, r.ok ? await menu() : undefined);
    }
    const u = await common.linkedUser(ctx);
    if (!u) return notLinked(ctx);
    state.delete(ctx.from.id);
    ctx.reply(`${await db.getSetting('support_welcome_message', 'Welcome to FINZO CLOUD Support.')}\n🎧 Support for ${u.full_name}. Choose an option:`, await menu());
  });
  bot.command('link', async (ctx) => {
    const r = await common.linkWithCode(ctx, ctx.message.text.split(/\s+/)[1]);
    ctx.reply(r.ok ? '✅ Account linked.' : `⚠️ ${r.error}`, r.ok ? await menu() : undefined);
  });
  bot.command('cancel', async (ctx) => { const was = state.get(ctx.from.id); state.delete(ctx.from.id); ctx.reply(was && was.chat ? '🛑 Live chat ended.' : '✖️ Cancelled.', await menu()); });

  bot.use(async (ctx, next) => {
    if (!ctx.from) return;
    const u = await common.linkedUser(ctx);
    if (!u) return notLinked(ctx);
    if (u.status === 'banned') return ctx.reply('🚫 Account banned.');
    const text = ctx.message && ctx.message.text;
    const s = state.get(ctx.from.id);
    if (text && (text.startsWith('/') || (LABELS.has(text) && !(s && s.chat)))) { if (!(s && s.chat && text === '/cancel')) state.delete(ctx.from.id); }
    ctx.state.user = u; return next();
  });

  const gated = (key, fn) => util.guard(key, fn);

  // ---------- tickets ----------
  async function ticketList(ctx) {
    const t = (await support.listTickets(ctx.state.user.id)).filter((x) => x.category !== 'chat' || true);
    if (!t.length) return ctx.reply('📭 You have no tickets.');
    ctx.reply('🎫 Your tickets:', Markup.inlineKeyboard(t.slice(0, 10).map((x) => [Markup.button.callback(`${x.category === 'chat' ? '💬' : '🎫'} ${x.ticket_code} · ${x.status}${Number(x.unread) ? ` · ${x.unread} new` : ''}`, `tk:${x.ticket_code}`)])));
  }
  bot.hears(L.TICKETS, gated('support', ticketList)); bot.command('tickets', gated('support', ticketList));

  bot.action(/^tk:(\w+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const t = await support.getTicket(ctx.state.user.id, ctx.match[1]);
    if (!t) return ctx.reply('⚠️ Ticket not found.');
    const msgs = t.messages.slice(-8).map((m) => `${m.sender === 'admin' ? '🎧 Support' : '🙋 You'}: ${esc(m.body)}`).join('\n\n');
    ctx.reply(`🎫 <b>${t.ticket_code}</b> · ${t.status}\n${esc(t.subject)}\n\n${msgs}`, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('↩️ Reply', `rp:${t.ticket_code}`)]]) });
  });
  bot.action(/^rp:(\w+)$/, async (ctx) => { await ctx.answerCbQuery(); state.set(ctx.from.id, { step: 'reply', code: ctx.match[1] }); ctx.reply('✍️ Type your reply (or /cancel):'); });

  const startCreate = (ctx, category = null, extra = {}) => {
    state.set(ctx.from.id, { step: category ? 'subject' : 'category', category, ...extra });
    if (category) return ctx.reply('✍️ Enter a short subject (or /cancel):');
    ctx.reply('🗂 Choose a category:', Markup.inlineKeyboard(Object.entries(CAT_LABEL).map(([k, v]) => [Markup.button.callback(v, `cc:${k}`)])));
  };
  bot.hears(L.NEW, gated('support', (ctx) => startCreate(ctx))); bot.command('newticket', gated('support', (ctx) => startCreate(ctx)));
  bot.action(/^cc:(\w+)$/, async (ctx) => { await ctx.answerCbQuery(); const s = state.get(ctx.from.id) || {}; state.set(ctx.from.id, { ...s, step: 'subject', category: ctx.match[1] }); ctx.reply('✍️ Enter a short subject (or /cancel):'); });

  bot.hears(L.LISTING, gated('support', async (ctx) => {
    const c = await support.context(ctx.state.user.id);
    const all = (await db.query('SELECT id,listing_code,status,price FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5', [ctx.state.user.id])).rows;
    let out = '📋 <b>Your latest listings</b>\n' + (all.map((l) => `🧾 ${l.listing_code} · ${l.status} · ${l.price}`).join('\n') || 'None');
    if (c.rejected.length) out += '\n\n❌ <b>Rejected</b>\n' + c.rejected.map((l) => `${l.listing_code}\n❗ Reason: ${esc(l.rejection_reason)}\n📅 Submitted: ${l.created_at.toISOString().slice(0, 10)} · Status: ${l.status}`).join('\n\n');
    await ctx.reply(out, { parse_mode: 'HTML', ...(c.rejected.length ? Markup.inlineKeyboard(c.rejected.map((l) => [Markup.button.callback(`🔁 Appeal ${l.listing_code}`, `appeal:${l.id}`)])) : {}) });
  }));
  bot.action(/^appeal:(.+)$/, async (ctx) => { await ctx.answerCbQuery(); state.set(ctx.from.id, { step: 'body', category: 'listing', listingId: ctx.match[1], subject: 'Listing appeal' }); ctx.reply('✍️ Explain why this listing should be reviewed again:'); });

  bot.hears(L.PAY, gated('support', async (ctx) => {
    const c = await support.context(ctx.state.user.id);
    const txt = c.payments.length ? c.payments.map((p) => `💳 Txn ${p.txn_code} · ${p.listing_code || '-'}\n💰 ${p.amount} · ${p.status}${p.reference ? ` · Ref ${esc(p.reference)}` : ''}\n📅 ${p.created_at.toISOString().slice(0, 10)}`).join('\n\n') : '📭 No payments yet.';
    ctx.reply(`💳 <b>Recent payments</b>\n${txt}`, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('🚨 Report a payment problem', 'cc:payment')]]) });
  }));
  bot.hears(L.WD, gated('support', async (ctx) => {
    const c = await support.context(ctx.state.user.id);
    const txt = c.withdrawals.length ? c.withdrawals.map((w) => `🏧 ${w.withdrawal_code} · ${w.amount} · ${w.status}${w.status === 'rejected' ? `\n❗ Reason: ${esc(w.rejection_reason)}` : ''}${w.status === 'paid' ? `\n✅ Paid to ${esc(w.masked)} (${esc(w.holder_name)}) · Ref ${esc(w.payment_reference)}` : ''}`).join('\n\n') : '📭 No withdrawals yet.';
    ctx.reply(`🏧 <b>Recent withdrawals</b>\n${txt}`, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('🚨 Report a withdrawal problem', 'cc:withdrawal')]]) });
  }));
  bot.hears(L.ACC, gated('support', (ctx) => startCreate(ctx, 'account')));
  bot.hears(L.TXN, async (ctx) => {
    const r = (await db.query('SELECT txn_code,type,amount,created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10', [ctx.state.user.id])).rows;
    ctx.reply(r.length ? '📜 ' + r.map((t) => `${t.txn_code} · ${t.type} · ${t.amount} · ${t.created_at.toISOString().slice(0, 10)}`).join('\n') : '📭 No transactions.');
  });
  const helpCenter = async (ctx) => {
    const r = (await db.query(`SELECT title,body FROM tutorials WHERE kind='help' AND published ORDER BY created_at LIMIT 10`)).rows;
    const faq = (await db.query('SELECT question,answer FROM faqs WHERE published ORDER BY sort_order LIMIT 8')).rows;
    const parts = [...r.map((h) => `📖 <b>${esc(h.title)}</b>\n${esc((h.body || '').slice(0, 400))}`), ...faq.map((q) => `❓ <b>${esc(q.question)}</b>\n${esc(q.answer.slice(0, 400))}`)];
    ctx.reply(parts.length ? parts.join('\n\n') : '📭 Help articles coming soon.', { parse_mode: 'HTML' });
  };
  bot.hears(L.HELP, helpCenter); bot.command('help', helpCenter);
  bot.hears(L.HOME, async (ctx) => ctx.reply('🏠 Main menu', await menu()));

  // ---------- live chat: messages are saved even when no admin is online ----------
  const startChat = async (ctx) => {
    const online = await support.adminsOnline();
    state.set(ctx.from.id, { chat: true });
    await ctx.reply(`💬 <b>Live chat started.</b>\n${online ? '🟢 Our team is online.' : '🔴 Our team is offline right now — your messages are saved and an admin will reply here as soon as they are back.'}\nType your message. Tap "${L.END}" or send /cancel to stop.`, { parse_mode: 'HTML', ...(await menu(true)) });
  };
  bot.hears(L.CHAT, gated('livechat', startChat)); bot.command('chat', gated('livechat', startChat));
  bot.hears(L.END, async (ctx) => { state.delete(ctx.from.id); ctx.reply('🛑 Live chat ended. You will still get a notification when an admin replies.', await menu()); });

  bot.on('text', async (ctx) => {
    const s = state.get(ctx.from.id);
    const text = ctx.message.text.trim();
    if (!s) return ctx.reply('👆 Choose an option from the menu.', await menu());
    try {
      if (s.chat) {
        const r = await support.chatSend(ctx.state.user.id, text, 'telegram');
        return ctx.reply(r.auto_reply ? `✅ Saved.\n🔴 ${r.auto_reply}` : (r.admin_online ? '✅ Sent.' : '✅ Saved.'));
      }
      if (s.step === 'reply') { state.delete(ctx.from.id); await support.userReply(ctx.state.user.id, s.code, text, 'telegram'); return ctx.reply('✅ Reply sent.'); }
      if (s.step === 'subject') { s.subject = text; s.step = 'body'; return ctx.reply('✍️ Describe your problem:'); }
      if (s.step === 'body') {
        state.delete(ctx.from.id);
        const t = await support.createTicket(ctx.state.user.id, { category: s.category || 'other', subject: s.subject || 'Support request', body: text, listingId: s.listingId, source: 'telegram' });
        return ctx.reply(`🎫 Ticket <b>${t.ticket_code}</b> created. It is also visible on the website.`, { parse_mode: 'HTML', ...(await menu()) });
      }
    } catch (e) { state.delete(ctx.from.id); return ctx.reply(`⚠️ ${e.message}`, await menu()); }
  });

  bot.catch((e, ctx) => { console.error('[support]', e); ctx.reply('⚠️ Something went wrong.').catch(() => {}); });
  return bot;
}

function start(app) {
  const bot = createBot();
  let handle = null;
  common.launch(bot, 'support', app, config.bots.supportToken, COMMANDS).then((h) => { handle = h; }).catch((e) => console.error('[support] launch failed:', e.message));
  return { stop: async (sig) => handle && handle.stop(sig) };
}
module.exports = { createBot, start };
