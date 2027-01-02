'use strict';
const fs = require('fs');
const { Telegraf, Markup } = require('telegraf');
const config = require('../../config');
const db = require('../../backend/db');
const common = require('../common');
const util = require('../util');
const listings = require('../../backend/services/listings');
const wallet = require('../../backend/services/wallet');
const referrals = require('../../backend/services/referrals');
const bulk = require('../../backend/services/bulk');
const giftcards = require('../../backend/services/giftcards');
const features = require('../../backend/services/features');
const proofs = require('../../backend/services/proofs');
const telegramLink = require('../../backend/services/telegramLink');
const brand = require('../../backend/services/brand');
const giveawaysSvc = require('../../backend/services/giveaways');
const { esc } = require('../../backend/services/telegram');
const mediaSvc = require('../../backend/services/media');
const botAuth = require('../authFlow');

// In-memory conversation state (single instance). For multi-instance deploys move this to Redis.
const state = new Map();

const L = { SELL: '💼 Sell Services', LIST: '📋 My Services', BAL: '💰 Balance', PAY: '🏦 Payout', GIFT: '🎁 Gift Cards', REF: '🤝 My Referrals', NOTIF: '🔔 Notifications', SUP: '🛟 Support', TUT: '🎓 Tutorials', GW: '🎉 Giveaways', LB: '🏆 Leaderboard', PROF: '👤 Profile', SET: '⚙️ Settings', WEB: '🌐 Open Website' };
const SUB = { // main item -> sub menu. Opening one hides the other main items and shows only its own sub commands.
  [L.SELL]: { key: 'sell', items: [['🤖 Sell Through Bot', 'a:sell_single'], ['📦 Bulk Submission', 'a:sell_bulk'], ['🌐 Sell on Website', 'url:#/sell']] },
  [L.LIST]: { key: 'mylistings', items: [['📋 All Services', 'a:lst:all:1'], ['⏳ Pending Services', 'a:lst:pending:1'], ['✅ Approved Services', 'a:lst:approved:1'], ['❌ Rejected Services', 'a:lst:rejected:1'], ['💵 Paid Services', 'a:lst:paid:1']] },
  [L.BAL]: { key: 'balance', items: [['🧾 Wallet Summary', 'main'], ['🕘 Withdrawal History', 'a:whist']] },
  [L.PAY]: { key: 'payout', items: [['💸 Withdraw Money', 'main'], ['🕘 Withdrawal History', 'a:whist'], ['➕ Add Payout Account', 'url:#/payout']] },
  [L.GIFT]: { key: 'giftcards', items: [['🛍 Browse Gift Cards', 'main'], ['📦 My Gift Card Orders', 'a:gorders']] },
};
const BACK = '⬅️ Back to Menu';
const SUB_LABELS = new Set([BACK, ...Object.values(SUB).flatMap((m) => m.items.map((i) => i[0]))]);
const LABELS = new Set([...Object.values(L), ...SUB_LABELS]);
const ack = (ctx, text) => (ctx.callbackQuery ? ctx.answerCbQuery(text).catch(() => {}) : null);
const COMMANDS = [
  { command: 'start', description: '🏠 Start / main menu' }, { command: 'sell', description: '💼 Sell a service' }, { command: 'listings', description: '📋 My services' },
  { command: 'balance', description: '💰 Wallet balance' }, { command: 'withdraw', description: '💸 Withdraw money' }, { command: 'giftcards', description: '🎁 Buy gift cards' },
  { command: 'referrals', description: '🤝 Referral link' }, { command: 'notifications', description: '🔔 Notifications' }, { command: 'support', description: '🛟 Contact support' },
  { command: 'giveaways', description: '🎉 Giveaways' }, { command: 'leaderboard', description: '🏆 Leaderboard' }, { command: 'profile', description: '👤 My profile' }, { command: 'cancel', description: '✖️ Cancel what I am doing' },
];

async function mainMenu() {
  const f = await features.getFeatures();
  const items = [[L.SELL, f.sell], [L.LIST, f.mylistings], [L.BAL, f.balance], [L.PAY, f.payout], [L.GIFT, f.giftcards], [L.REF, f.referrals], [L.GW, f.giveaways], [L.LB, f.leaderboard], [L.NOTIF, f.notifications],
    [L.SUP, f.support], [L.TUT, f.tutorials], [L.PROF, f.profile], [L.SET, f.settings], [L.WEB, f.website]].filter(([, on]) => on !== false).map(([l]) => l);
  const rows = []; for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return Markup.keyboard(rows).resize();
}

const fmtListing = (l) => `<b>${esc(l.listing_code)}</b> · ${esc(l.service_name)}${l.contact_email ? ' · ' + esc(l.contact_email) : ''}\nStatus: <b>${esc(l.status)}</b> · ${l.price}${l.rejection_reason ? `\nReason: ${esc(l.rejection_reason)}` : ''}`;
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const urlButtons = (rows) => (rows.flat().every((b) => !b.url || util.canButtonUrl(b.url)) ? Markup.inlineKeyboard(rows) : null);

function createBot() {
  const bot = new Telegraf(config.bots.sellerToken);
  const actions = []; const _action = bot.action.bind(bot);
  bot.action = (pattern, ...fns) => { actions.push([pattern, fns[fns.length - 1]]); return _action(pattern, ...fns); };
  async function runAction(ctx, data) {
    for (const [pat, fn] of actions) {
      const m = typeof pat === 'string' ? (pat === data ? [data] : null) : pat.exec(data);
      if (m) { ctx.match = m; return fn(ctx); }
    }
    return ctx.reply('That option is not available.');
  }
  util.logUpdates(bot, 'seller');

  // ---------- start / account linking ----------
  async function offerRegistration(ctx) {
    const b = await brand.get();
    await ctx.reply(`Welcome to ${b.name}!\n\nTo use the bot you need a ${b.name} account. Tap the button below: the website opens with your Telegram already connected, so you do not need any code.`);
    await ctx.reply('Or sign up / log in right here in the chat with your email and password:', botAuth.menu());
    try {
      const token = await telegramLink.createSignupToken(ctx.from);
      const ref = state.get(`ref:${ctx.from.id}`);
      const rows = [[Markup.button.url('Create account (auto-linked)', util.appUrl(`#/register?tg=${token}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}`))], [Markup.button.url('I already have an account', util.appUrl(`#/login?tg=${token}`))]];
      const kb = urlButtons(rows);
      if (kb) return ctx.reply('Choose one:', kb);
      return ctx.reply(`Open ${util.appUrl(`#/register?tg=${token}`)} in your browser to create your account.`);
    } catch (e) { console.error('[seller] could not create signup token:', e.message); return ctx.reply(`Open ${util.appUrl('#/register')} to create your account, then send /start again.`); }
  }

  bot.start(async (ctx) => {
    const payload = (ctx.startPayload || '').trim();
    if (payload.startsWith('ref_')) state.set(`ref:${ctx.from.id}`, payload.slice(4));
    if (payload.startsWith('link_')) {
      const r = await common.linkWithCode(ctx, payload.slice(5));
      return ctx.reply(r.ok ? 'Your account is linked! Everything is now connected.' : `${r.error}`, r.ok ? await mainMenu() : undefined);
    }
    const u = await common.linkedUser(ctx);
    await util.sendLogo(ctx, undefined, 'seller');
    if (u) return ctx.reply(`${await db.getSetting('bot_welcome_message', 'Welcome to ZOVO Seller.')}\nWelcome back, ${u.full_name}!`, await mainMenu());
    return offerRegistration(ctx);
  });
  bot.command('link', async (ctx) => {
    const r = await common.linkWithCode(ctx, ctx.message.text.split(/\s+/)[1]);
    return ctx.reply(r.ok ? 'Account linked.' : `${r.error}`, r.ok ? await mainMenu() : undefined);
  });
  bot.command('cancel', async (ctx) => { state.delete(ctx.from.id); botAuth.cancel(ctx.from.id); return ctx.reply('Cancelled.', await mainMenu()); });
  bot.command('help', async (ctx) => ctx.reply('ℹUse the menu buttons or commands:\n/sell /listings /balance /withdraw /giftcards /referrals /notifications /support /profile\n/cancel stops what you are doing.'));

  // ---------- gate: linked + active + channel membership ----------
  async function gate(ctx, next) {
    if (!ctx.from) return;
    const text = ctx.message && ctx.message.text;
    if (text && (text === '/cancel' || text.startsWith('/start') || text.startsWith('/link') || text.startsWith('/help'))) return next();
    if (ctx.callbackQuery && ctx.callbackQuery.data === 'verify_membership') return next();
    const u = await common.linkedUser(ctx);
    if (!u) { if (await botAuth.handle(ctx, { mainMenu, refOf: (id) => state.get(`ref:${id}`) })) return; return offerRegistration(ctx); }
    if (u.status !== 'active') return ctx.reply(`Your account is ${u.status}. Please contact support.`);
    const m = await common.checkMembership(ctx);
    if (!m.ok) {
      const rows = m.missing.map((c) => [Markup.button.url(`Join ${c.title}`, c.url)]);
      rows.push([Markup.button.callback('Verify Membership', 'verify_membership')]);
      return ctx.reply('Please join the required channel(s), then tap Verify Membership.' + (m.errors.length ? '\n(Some channels could not be checked: make sure the bot is an admin there.)' : ''), Markup.inlineKeyboard(rows));
    }
    if (text && (text.startsWith('/') || LABELS.has(text))) { state.delete(ctx.from.id); await util.tidy(ctx); } // a menu choice abandons any half-finished flow and clears the old messages
    ctx.state.user = u; return next();
  }
  bot.use(util.scope);
  bot.use(gate);

  bot.action('verify_membership', async (ctx) => {
    await ack(ctx);
    const m = await common.checkMembership(ctx);
    if (m.ok) return ctx.reply('Membership verified.', await mainMenu());
    return ctx.reply('Still missing: ' + m.missing.map((c) => c.title).join(', '));
  });

  const mains = {};
  async function openSub(ctx, label) {
    const m = SUB[label]; const rows = [];
    for (let i = 0; i < m.items.length; i += 2) rows.push(m.items.slice(i, i + 2).map((x) => x[0]));
    rows.push([BACK]);
    return ctx.reply(`<b>${esc(label)}</b>\nChoose an option:`, { parse_mode: 'HTML', ...Markup.keyboard(rows).resize() });
  }
  const both = (label, cmd, key, fn) => {
    mains[label] = fn;
    const h = util.guard(key, SUB[label] ? (ctx) => openSub(ctx, label) : fn);
    bot.hears(label, h); bot.command(cmd, h);
  };

  // ================= SELL =================
  both(L.SELL, 'sell', 'sell', (ctx) => ctx.reply('How do you want to sell?', Markup.inlineKeyboard([
    [Markup.button.callback('Sell Through Bot (single)', 'sell_single')],
    [Markup.button.callback('Bulk Submission (text)', 'sell_bulk')],
    ...(util.canButtonUrl(config.websiteUrl) ? [[Markup.button.url('Sell Through Website', util.appUrl('#/sell'))]] : []),
  ])));

  async function sellFields() { return (await db.query(`SELECT * FROM listing_fields WHERE enabled ORDER BY sort_order`)).rows; }

  bot.action('sell_single', async (ctx) => {
    await ack(ctx);
    if (!(await features.isEnabled('sell'))) return ctx.reply(util.DISABLED);
    const cats = (await db.query('SELECT category_code, category_name, base_price FROM pricing_rules WHERE active AND (active_from IS NULL OR active_from<=now()) AND (active_until IS NULL OR active_until>=now()) ORDER BY category_name')).rows;
    const ex = await db.getSetting('example_instructions', '');
    const examples = (await db.query(`SELECT title, body, media_url, media_path, media_type FROM tutorials WHERE kind='example' AND published ORDER BY created_at`)).rows;
    state.set(ctx.from.id, { flow: 'sell', step: 'category', data: {}, extra: {} });
    await ctx.reply(`<b>Example & instructions</b>\n${esc(ex)}`, { parse_mode: 'HTML' });
    for (const e of examples) {
      const caption = `${e.title}\n${e.body || ''}`.slice(0, 1000);
      try {
        if (e.media_path) await ctx.replyWithPhoto({ source: mediaSvc.fileFor(e.media_path) }, { caption });
        else await ctx.reply(`${caption}${e.media_url ? `\n${e.media_url}` : ''}`);
      } catch (err) { await ctx.reply(caption); }
    }
    if (!cats.length) return ctx.reply('No categories are open for submission right now.');
    await ctx.reply('Choose a service category:', Markup.inlineKeyboard(cats.map((c) => [Markup.button.callback(`${c.category_name} (from ${c.base_price})`, `cat:${c.category_code}`)])));
  });

  bot.action(/^cat:(.+)$/, async (ctx) => {
    await ack(ctx);
    const s = state.get(ctx.from.id); if (!s || s.flow !== 'sell') return;
    s.data.category = ctx.match[1]; s.fields = await sellFields(); s.i = 0; s.step = 'fields';
    return askField(ctx, s);
  });

  const SURNAME_KB = Markup.inlineKeyboard([[Markup.button.callback('How to Find Your Surname?', 'surname_video')]]);
  async function askField(ctx, s) {
    const f = s.fields[s.i];
    if (!f) return preview(ctx, s);
    const head = `<b>Step ${s.i + 1} of ${s.fields.length}: ${esc(f.label)}</b>${f.help_text ? `\n${esc(f.help_text)}` : ''}${f.required ? '' : '\n<i>Optional — send "skip" to leave it empty.</i>'}`;
    if (f.field_type === 'image') return ctx.reply(`${head}\nSend ONE screenshot as a photo. Never include passwords, keys or OTPs.`, { parse_mode: 'HTML' });
    if (f.field_type === 'select') return ctx.reply(head, { parse_mode: 'HTML', ...Markup.inlineKeyboard((f.options || []).map((o, i) => [Markup.button.callback(o, `sel:${i}`)])) });
    const hint = f.field_type === 'date' ? '\nFormat: YYYY-MM-DD' : (f.field_type === 'email' ? '\nEnter a valid email address.' : '');
    return ctx.reply(head + hint, { parse_mode: 'HTML', ...(f.field_key === 'surname' ? SURNAME_KB : {}) });
  }
  async function advance(ctx, s) { s.i += 1; return askField(ctx, s); }

  bot.action(/^sel:(\d+)$/, async (ctx) => {
    await ack(ctx);
    const s = state.get(ctx.from.id); if (!s || s.flow !== 'sell' || s.step !== 'fields') return;
    const f = s.fields[s.i]; if (!f || f.field_type !== 'select') return;
    s.extra[f.field_key] = (f.options || [])[Number(ctx.match[1])]; return advance(ctx, s);
  });

  bot.on('photo', async (ctx, next) => {
    const s = state.get(ctx.from.id);
    if (!s || s.flow !== 'sell' || s.step !== 'fields') return ctx.reply('ℹTap "Sell Services" first.');
    const f = s.fields[s.i];
    if (!f || f.field_type !== 'image') return ctx.reply('ℹI am waiting for text for this step, not a photo.');
    if (ctx.message.media_group_id) return ctx.reply('Only ONE screenshot is allowed. Please send a single photo.');
    const p = ctx.message.photo[ctx.message.photo.length - 1];
    const link = await ctx.telegram.getFileLink(p.file_id);
    const buf = Buffer.from(await (await fetch(link.href)).arrayBuffer());
    try { listings.validateScreenshot(buf, 'image/jpeg', Number(await db.getSetting('max_screenshot_mb', 5))); } catch (e) { return ctx.reply(`${e.message}`); }
    s.data.screenshot = { buffer: buf, mime: 'image/jpeg' };
    return advance(ctx, s);
  });

  bot.action('surname_video', async (ctx) => {
    await ack(ctx);
    const t = (await db.query(`SELECT title,body,media_url,media_path FROM tutorials WHERE kind='surname_video' AND published ORDER BY created_at DESC LIMIT 1`)).rows[0];
    if (!t || (!t.media_path && !t.media_url)) return ctx.reply('ℹThe surname tutorial video is not available yet.');
    const caption = [t.title, t.body].filter(Boolean).join('\n').slice(0, 1000);
    try {
      if (t.media_path) await ctx.replyWithVideo({ source: mediaSvc.fileFor(t.media_path) }, { caption });
      else await ctx.reply(`${caption}\n${t.media_url}`);
    } catch (e) { await ctx.reply(`The video could not be sent here. Watch it on the website: ${util.appUrl('#/sell')}`); }
  });

  function readField(f, text, s) { // returns error string or null
    if (!f.required && /^skip$/i.test(text)) return null;
    if (f.field_key === 'email') { if (!bulk.EMAIL_RE.test(text)) return 'That does not look like a valid email address.'; s.data.email = text.toLowerCase(); return null; }
    if (f.field_key === 'first_name') { if (!bulk.NAME_RE.test(text)) return 'Please enter a valid first name (letters only).'; s.data.firstName = text; return null; }
    if (f.field_key === 'surname') { if (!bulk.NAME_RE.test(text)) return 'Please enter a valid surname (letters only).'; s.data.surname = text; return null; }
    if (f.field_key === 'service_date') { if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) return 'Please use the format YYYY-MM-DD.'; s.data.date = text; return null; }
    if (f.field_type === 'email' && !bulk.EMAIL_RE.test(text)) return 'Please enter a valid email address.';
    if (f.field_type === 'number' && !Number.isFinite(Number(text))) return 'Please enter a number.';
    if (f.field_type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text)))) return 'Please use the format YYYY-MM-DD.';
    if (text.length > 1000) return 'That is too long.';
    s.extra[f.field_key] = text; return null;
  }

  async function preview(ctx, s) {
    const q = await listings.quote(s.data.category, s.data.date || null);
    if (!q.eligible) {
      const di = s.fields.findIndex((f) => f.field_key === 'service_date');
      if (di >= 0) { s.i = di; delete s.data.date; await ctx.reply(`Not eligible: ${q.reason}. Please send another date.`); return askField(ctx, s); }
      state.delete(ctx.from.id); return ctx.reply(`Not eligible: ${q.reason}`);
    }
    s.data.price = q.price; s.step = 'confirm';
    const rules = (q.snapshot.eligibility_rules || []).map((r) => `• ${esc(r)}`).join('\n') || 'None';
    const custom = s.fields.filter((f) => !f.system && s.extra[f.field_key]).map((f) => `${esc(f.label)}: ${esc(s.extra[f.field_key])}`).join('\n');
    return ctx.reply(`<b>Preview</b>\nCategory: ${esc(s.data.category)}\nEmail: ${esc(s.data.email || '-')}\nFirst name: ${esc(s.data.firstName || '-')}\nSurname: ${esc(s.data.surname || '-')}\nDate: ${esc(s.data.date || 'n/a')}\nScreenshot: ${s.data.screenshot ? 'attached' : 'none'}${custom ? `\n${custom}` : ''}\nEligibility rules:\n${rules}\nPrice: <b>${q.price}</b>`, {
      parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('Confirm Submission', 'sell_confirm')], [Markup.button.callback('Edit', 'sell_single'), Markup.button.callback('Cancel', 'sell_cancel')]]),
    });
  }

  bot.action('sell_cancel', async (ctx) => { await ack(ctx); state.delete(ctx.from.id); ctx.reply('Cancelled.', await mainMenu()); });
  bot.action('sell_confirm', async (ctx) => {
    await ack(ctx); const s = state.get(ctx.from.id);
    if (!s || s.step !== 'confirm') return;
    state.delete(ctx.from.id); // prevents double submission on repeated taps
    try {
      const l = await listings.createListing(ctx.state.user.id, { categoryCode: s.data.category, email: s.data.email, firstName: s.data.firstName, surname: s.data.surname, serviceDate: s.data.date, extra: s.extra, screenshot: s.data.screenshot, source: 'bot' });
      await ctx.reply(`Submitted: <b>${l.listing_code}</b> — pending review.`, { parse_mode: 'HTML', ...(await mainMenu()) });
    } catch (e) { await ctx.reply(`Could not submit: ${e.message}`, await mainMenu()); }
  });

  bot.action('sell_bulk', async (ctx) => {
    await ack(ctx);
    if (!(await features.isEnabled('bulk'))) return ctx.reply(util.DISABLED);
    state.set(ctx.from.id, { flow: 'bulk', step: 'bulk' });
    const cats = (await db.query('SELECT category_code FROM pricing_rules WHERE active')).rows.map((r) => r.category_code).join(', ');
    ctx.reply(`Send rows, one per line:\ncategory_code,email,first_name,surname,YYYY-MM-DD(optional),description(optional)\n\nCategories: ${cats}\nA CSV template is available on the website (Bulk Submission).`);
  });
  bot.action('bulk_confirm', async (ctx) => {
    await ack(ctx); const s = state.get(ctx.from.id); if (!s || !s.bulk) return;
    state.delete(ctx.from.id);
    const r = await listings.bulkCreate(ctx.state.user.id, s.bulk.valid, require('crypto').randomUUID());
    ctx.reply(`Created ${r.created.length}, failed ${r.failed.length}.`, await mainMenu());
  });

  // ================= LISTINGS =================
  async function showListings(ctx, status, page = 1) {
    const r = await listings.listForUser(ctx.state.user.id, { status, page, pageSize: 5 });
    if (!r.rows.length) return ctx.reply('No listings yet.');
    const nav = [];
    if (page > 1) nav.push(Markup.button.callback('Prev', `lst:${status || 'all'}:${page - 1}`));
    if (page * 5 < r.total) nav.push(Markup.button.callback('Next ', `lst:${status || 'all'}:${page + 1}`));
    return ctx.reply(r.rows.map(fmtListing).join('\n\n'), { parse_mode: 'HTML', ...Markup.inlineKeyboard([
      [Markup.button.callback('All', 'lst:all:1'), Markup.button.callback('Pending', 'lst:pending:1'), Markup.button.callback('Approved', 'lst:approved:1')],
      [Markup.button.callback('Rejected', 'lst:rejected:1'), Markup.button.callback('Paid', 'lst:paid:1')], nav]) });
  }
  both(L.LIST, 'listings', 'mylistings', (ctx) => showListings(ctx));
  bot.action(/^lst:(\w+):(\d+)$/, async (ctx) => { await ack(ctx); await showListings(ctx, ctx.match[1] === 'all' ? null : ctx.match[1], Number(ctx.match[2])); });

  // ================= WALLET / PAYOUT / WITHDRAWALS =================
  both(L.BAL, 'balance', 'balance', async (ctx) => {
    const w = await wallet.getWallet(ctx.state.user.id);
    ctx.reply(`<b>Wallet</b>\nAvailable: ${inr(w.available)}\nHold: ${inr(w.hold)}\nWithdrawn: ${inr(w.withdrawn)}\nPending withdrawals: ${inr(w.pending_withdrawals)}\nLifetime: ${inr(w.lifetime)}`, { parse_mode: 'HTML' });
  });

  both(L.PAY, 'withdraw', 'payout', async (ctx) => {
    const methods = await db.getSetting('supported_payment_methods', ['bank', 'upi']);
    const accts = (await db.query('SELECT id,masked,method FROM bank_accounts WHERE user_id=$1', [ctx.state.user.id])).rows.filter((a) => methods.includes(a.method));
    const min = await db.getSetting('min_withdrawal'); const fee = await db.getSetting('withdrawal_fee'); const g = await features.gstSettings();
    const rows = accts.map((a) => [Markup.button.callback(`${a.method === 'upi' ? '' : ''} ${a.masked}`, `wd:${a.id}`)]);
    rows.push([Markup.button.callback('Withdrawal history', 'whist')]);
    if (util.canButtonUrl(config.websiteUrl)) rows.push([Markup.button.url('Add payout account (website)', util.appUrl('#/payout'))]);
    const head = `<b>Payout</b>\nAllowed methods: ${methods.map((m) => m.toUpperCase()).join(', ') || 'none'}\nMinimum ${inr(min)} · Fee ${inr(fee)}${g.onWithdrawal && g.percent ? ` · GST ${g.percent}%` : ''}`;
    ctx.reply(accts.length ? `${head}\nChoose a payout account:` : `${head}\n\nYou have no payout account for the enabled methods yet. Add one on the website.`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) });
  });
  bot.action(/^wd:(.+)$/, async (ctx) => {
    await ack(ctx);
    if (!(await features.isEnabled('withdrawals'))) return ctx.reply(util.DISABLED);
    state.set(ctx.from.id, { flow: 'wd', step: 'wd_amount', acct: ctx.match[1] }); ctx.reply('Enter the amount to withdraw:');
  });
  bot.action('wd_ok', async (ctx) => {
    await ack(ctx); const s = state.get(ctx.from.id); if (!s || s.step !== 'wd_confirm') return;
    state.delete(ctx.from.id);
    try {
      const w = await wallet.requestWithdrawal(ctx.state.user.id, s.acct, s.amount, `bot:${ctx.from.id}:${ctx.callbackQuery.message.message_id}`);
      ctx.reply(`Withdrawal <b>${esc(w.withdrawal_code)}</b> requested. Order ID: <b>${esc(w.order_id)}</b>`, { parse_mode: 'HTML' });
    } catch (e) { ctx.reply(`${e.message}`); }
  });
  bot.action('wd_no', async (ctx) => { await ack(ctx); state.delete(ctx.from.id); ctx.reply('Cancelled.'); });

  bot.action('whist', async (ctx) => {
    await ack(ctx);
    const r = (await db.query(`SELECT w.withdrawal_code,w.order_id,w.amount,w.net_amount,w.status,w.created_at,w.paid_at,(w.proof_path IS NOT NULL) has_proof,b.method FROM withdrawals w JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.user_id=$1 ORDER BY w.created_at DESC LIMIT 10`, [ctx.state.user.id])).rows;
    if (!r.length) return ctx.reply('No withdrawals yet.');
    const icon = { paid: '', pending: '', processing: '', approved: '', rejected: '' };
    const text = r.map((w) => `${icon[w.status] || '•'} <b>${esc(w.order_id || w.withdrawal_code)}</b>\n${inr(w.amount)}${w.net_amount ? ` (you receive ${inr(w.net_amount)})` : ''} · ${w.method.toUpperCase()} · ${esc(w.status)}\n${new Date(w.paid_at || w.created_at).toLocaleDateString('en-IN')}`).join('\n\n');
    const rows = r.filter((w) => w.has_proof).map((w) => [Markup.button.callback(`Payment screenshot · ${(w.order_id || w.withdrawal_code).slice(0, 8)}…`, `wproof:${w.withdrawal_code}`)]);
    ctx.reply(text, { parse_mode: 'HTML', ...(rows.length ? Markup.inlineKeyboard(rows) : {}) });
  });
  bot.action(/^wproof:(.+)$/, async (ctx) => {
    await ack(ctx);
    const w = (await db.query('SELECT proof_path FROM withdrawals WHERE withdrawal_code=$1 AND user_id=$2 AND proof_path IS NOT NULL', [ctx.match[1], ctx.state.user.id])).rows[0];
    if (!w || !fs.existsSync(proofs.fileFor(w.proof_path))) return ctx.reply('No payment screenshot is available for this withdrawal.');
    return ctx.replyWithPhoto({ source: proofs.fileFor(w.proof_path) }, { caption: 'Payment screenshot (only you can see this)' });
  });

  // ================= GIFT CARDS =================
  // Brands are shown page by page: one message can never hold hundreds of buttons (Telegram refuses it).
  const BRANDS_PER_PAGE = 8;
  async function showBrands(ctx, page = 0) {
    const c = await giftcards.catalog(ctx.state.user.id);
    if (!c.cards.length) return ctx.reply('No gift cards are available right now.');
    const brands = [...new Set(c.cards.map((g) => g.brand))].sort((x, y) => x.localeCompare(y));
    const pages = Math.max(1, Math.ceil(brands.length / BRANDS_PER_PAGE)); const pg = Math.min(Math.max(0, page), pages - 1);
    const rows = brands.slice(pg * BRANDS_PER_PAGE, (pg + 1) * BRANDS_PER_PAGE).map((name) => [Markup.button.callback(`🎁 ${name}`, `gcv:${brands.indexOf(name)}`)]);
    const nav = []; if (pg > 0) nav.push(Markup.button.callback('⬅️ Previous', `gcp:${pg - 1}`)); if (pg < pages - 1) nav.push(Markup.button.callback('Next ➡️', `gcp:${pg + 1}`)); if (nav.length) rows.push(nav);
    rows.push([Markup.button.callback('📦 My gift card orders', 'gorders')]);
    return ctx.reply(`<b>🎁 Gift Cards</b>\nYour balance: ${inr(c.balance)}${c.gst_percent ? `\nGST ${c.gst_percent}% is added to the price.` : ''}\nBrands: ${brands.length} · page ${pg + 1} of ${pages}\nChoose a brand:`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) });
  }
  both(L.GIFT, 'giftcards', 'giftcards', (ctx) => showBrands(ctx, 0));
  bot.action(/^gcp:(\d+)$/, async (ctx) => { await ack(ctx); return showBrands(ctx, Number(ctx.match[1])); });
  bot.action(/^gcv:(\d+)$/, async (ctx) => {
    await ack(ctx);
    const c = await giftcards.catalog(ctx.state.user.id); const brands = [...new Set(c.cards.map((g) => g.brand))].sort((x, y) => x.localeCompare(y));
    const name = brands[Number(ctx.match[1])]; if (!name) return showBrands(ctx, 0);
    const cards = c.cards.filter((g) => g.brand === name).slice(0, 40);
    const rows = cards.map((g) => [Markup.button.callback(`${g.name} · ${inr(g.price)}${g.in_stock ? '' : ' (out of stock)'}`, `gift:${g.id}`)]);
    rows.push([Markup.button.callback('⬅️ All brands', 'gcp:0')]);
    return ctx.reply(`<b>🎁 ${esc(name)}</b>\nYour balance: ${inr(c.balance)}\nChoose a card:`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) });
  });
  bot.action(/^gift:(.+)$/, async (ctx) => {
    await ack(ctx);
    const c = await giftcards.catalog(ctx.state.user.id); const g = c.cards.find((x) => x.id === ctx.match[1]);
    if (!g) return ctx.reply('Gift card not found.');
    if (!g.in_stock) return ctx.reply('This gift card is out of stock.');
    if (g.max_quantity < 1) return ctx.reply(`Your balance (${inr(c.balance)}) is not enough for one card (${inr(g.unit_total)} including GST).`);
    const qs = []; for (let q = 1; q <= Math.min(g.max_quantity, 5); q++) qs.push(Markup.button.callback(String(q), `giftq:${g.id}:${q}`));
    const rows = [qs]; if (g.max_quantity > 5) rows.push([Markup.button.callback(`Max (${g.max_quantity})`, `giftq:${g.id}:${g.max_quantity}`)]);
    ctx.reply(`<b>${esc(g.brand)} ${esc(g.name)}</b>\n${g.description ? esc(g.description) + '\n' : ''}${inr(g.price)} each (${inr(g.unit_total)} with GST)\nYou can buy up to <b>${g.max_quantity}</b> with your balance.\nChoose quantity:`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) });
  });
  bot.action(/^giftq:([^:]+):(\d+)$/, async (ctx) => {
    await ack(ctx);
    try {
      const q = await giftcards.quote(ctx.match[1], ctx.match[2]);
      ctx.reply(`<b>Order summary</b>\n${esc(q.card.brand)} ${esc(q.card.name)} × ${q.quantity}\nSubtotal: ${inr(q.subtotal)}\nGST ${q.gst_percent}%: ${inr(q.gst_amount)}\n<b>Total: ${inr(q.total)}</b> (from your wallet)`, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('Buy now', `giftbuy:${q.card.id}:${q.quantity}`), Markup.button.callback('Cancel', 'sell_cancel')]]) });
    } catch (e) { ctx.reply(`${e.message}`); }
  });
  bot.action(/^giftbuy:([^:]+):(\d+)$/, async (ctx) => {
    await ack(ctx, 'Processing…');
    try {
      const o = await giftcards.purchase(ctx.state.user.id, ctx.match[1], ctx.match[2], `gcbot:${ctx.from.id}:${ctx.callbackQuery.message.message_id}`);
      const codes = o.codes ? `\nYour code(s):\n${o.codes.map((c) => `<code>${esc(c)}</code>`).join('\n')}` : '\nWe will deliver your code(s) shortly. You will get a notification.';
      ctx.reply(`Order <b>${esc(o.order_code)}</b> placed! Paid ${inr(o.total)}.${codes}`, { parse_mode: 'HTML', _keep: true });
    } catch (e) { ctx.reply(`${e.message}`); }
  });
  bot.action('gorders', async (ctx) => {
    await ack(ctx);
    const r = (await giftcards.listOrders(ctx.state.user.id)).slice(0, 8);
    if (!r.length) return ctx.reply('No gift card orders yet.');
    ctx.reply(r.map((o) => `<b>${esc(o.order_code)}</b> · ${esc(o.card_name)} ×${o.quantity}\n${inr(o.total)} · ${esc(o.status)}${o.codes ? `\n${o.codes.map((c) => `<code>${esc(c)}</code>`).join(' ')}` : ''}`).join('\n\n'), { parse_mode: 'HTML' });
  });

  // ================= REFERRALS / NOTIFICATIONS / MISC =================
  both(L.REF, 'referrals', 'referrals', async (ctx) => {
    const s = await referrals.stats(ctx.state.user.id);
    const link = config.bots.sellerUsername ? `https://t.me/${config.bots.sellerUsername}?start=ref_${s.code}` : `${util.appUrl(`#/register?ref=${s.code}`)}`;
    const text = encodeURIComponent('Join me on ZOVO Seller and turn your services into withdrawable earnings:');
    const rows = [[Markup.button.url('✈️ Share on Telegram', `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${text}`), Markup.button.url('💬 Share on WhatsApp', `https://wa.me/?text=${text}%20${encodeURIComponent(link)}`)], [Markup.button.url('✉️ Share by Email', `mailto:?subject=${encodeURIComponent('Join me on ZOVO Seller')}&body=${text}%20${encodeURIComponent(link)}`)]].filter((r) => util.canButtonUrl(link) || true);
    await ctx.reply(`<b>🤝 Referrals</b>\nTotal: ${s.total} (qualified ${s.qualified})\nRewards paid: ${s.paid_rewards}\n\nYour link (tap to copy):\n<code>${esc(link)}</code>`, { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows.map((r) => r.filter((b) => !b.url || /^(https:|mailto:)/.test(b.url)))) });
  });
  both(L.GW, 'giveaways', 'giveaways', async (ctx) => {
    const list = await giveawaysSvc.listActive(ctx.state.user.id);
    if (!list.length) return ctx.reply('No giveaways are running right now. Check back soon!');
    const lines = list.filter((g) => g.status === 'active').slice(0, 8).map((g) => `<b>${esc(g.title)}</b> (${esc(g.period)})\nPrize: ${esc(g.prize_title)}\n${esc(g.criteria_label)}${g.criteria === 'leaderboard' ? '' : `: ${g.target}`}\nYour progress: ${g.my_progress ? g.my_progress.score : 0}${g.my_progress && g.my_progress.rank ? ` (rank ${g.my_progress.rank})` : ''}`);
    return ctx.reply(lines.join('\n\n') || 'No active giveaways.', { parse_mode: 'HTML' });
  });
  both(L.LB, 'leaderboard', 'leaderboard', async (ctx) => {
    const r = await giveawaysSvc.leaderboard('week', ctx.state.user.id);
    const medal = ['', '', ''];
    const top = r.rows.slice(0, 10).map((x) => `${medal[x.rank - 1] || `${x.rank}.`} ${esc(x.name)} - ${x.listings} approved`).join('\n');
    return ctx.reply(`<b>Weekly leaderboard</b>\n\n${top || 'No approved services yet this week.'}\n\n${r.mine ? `You are #${r.mine.rank} with ${r.mine.listings} approved` : 'Get a service approved to join the board.'}`, { parse_mode: 'HTML' });
  });
  both(L.NOTIF, 'notifications', 'notifications', async (ctx) => {
    const r = (await db.query('SELECT title,body,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 8', [ctx.state.user.id])).rows;
    ctx.reply(r.length ? r.map((n) => `<b>${esc(n.title)}</b>\n${esc(n.body || '')}`).join('\n\n') : 'No notifications.', { parse_mode: 'HTML' });
    await db.query('UPDATE notifications SET read=true WHERE user_id=$1', [ctx.state.user.id]);
  });
  both(L.SUP, 'support', 'support', (ctx) => ctx.reply('Support runs in our support bot (tickets and live chat), using the same account.', config.bots.supportUsername ? Markup.inlineKeyboard([[Markup.button.url('Open Support Bot', `https://t.me/${config.bots.supportUsername}`)]]) : undefined));
  bot.hears(L.TUT, util.guard('tutorials', async (ctx) => {
    const r = (await db.query(`SELECT t.title,t.body,t.media_url,c.name FROM tutorials t LEFT JOIN tutorial_categories c ON c.id=t.category_id WHERE t.published AND t.kind='tutorial' ORDER BY c.sort_order LIMIT 15`)).rows;
    ctx.reply(r.length ? r.map((t) => `<b>${esc(t.name || '')}: ${esc(t.title)}</b>\n${esc((t.body || '').slice(0, 300))}${t.media_url ? `\n${esc(t.media_url)}` : ''}`).join('\n\n') : 'No tutorials yet.', { parse_mode: 'HTML' });
  }));
  both(L.PROF, 'profile', 'profile', (ctx) => ctx.reply(`Name: ${ctx.state.user.full_name}\nEmail: ${ctx.state.user.email}`));
  bot.hears(L.SET, util.guard('settings', async (ctx) => {
    const p = (await db.query('SELECT website,telegram,email FROM notification_preferences WHERE user_id=$1', [ctx.state.user.id])).rows[0];
    ctx.reply('Notification settings (tap to toggle):', Markup.inlineKeyboard([[Markup.button.callback(`Telegram: ${p.telegram ? 'ON' : 'OFF'}`, 'tog:telegram')], [Markup.button.callback(`Email: ${p.email ? 'ON' : 'OFF'}`, 'tog:email')], [Markup.button.callback(`Website: ${p.website ? 'ON' : 'OFF'}`, 'tog:website')]]));
  }));
  bot.action(/^tog:(telegram|email|website)$/, async (ctx) => {
    const col = ctx.match[1]; // whitelisted by regex
    await db.query(`UPDATE notification_preferences SET ${col}=NOT ${col} WHERE user_id=$1`, [ctx.state.user.id]);
    await ack(ctx, 'Updated');
  });
  bot.hears(L.WEB, util.guard('website', async (ctx) => {
    const b = await brand.get();
    return ctx.reply(`${b.name} website / Mini App:`, util.canButtonUrl(config.websiteUrl) ? Markup.inlineKeyboard([[Markup.button.webApp('Open Mini App', util.appUrl())]]) : undefined);
  }));

  // ---------- sub commands ----------
  bot.hears(BACK, async (ctx) => ctx.reply('Main menu', await mainMenu()));
  for (const [parent, m] of Object.entries(SUB)) {
    for (const [label, act] of m.items) {
      bot.hears(label, util.guard(m.key, async (ctx) => {
        if (act === 'main') return mains[parent](ctx);
        if (act.startsWith('a:')) return runAction(ctx, act.slice(2));
        if (act.startsWith('url:')) return ctx.reply(util.canButtonUrl(config.websiteUrl) ? 'Open on the website:' : `Open ${util.appUrl(act.slice(4))}`, util.canButtonUrl(config.websiteUrl) ? Markup.inlineKeyboard([[Markup.button.url(label, util.appUrl(act.slice(4)))]]) : undefined);
      }));
    }
  }

  // ================= free-text steps (sell fields, bulk, withdrawal amount) =================
  bot.on('text', async (ctx, next) => {
    const s = state.get(ctx.from.id);
    if (!s) return next();
    const text = ctx.message.text.trim();
    if (s.flow === 'sell' && s.step === 'fields') {
      const f = s.fields[s.i];
      if (!f || f.field_type === 'image' || f.field_type === 'select') return ctx.reply(f && f.field_type === 'image' ? 'Please send the screenshot as a photo.' : 'Please choose one of the buttons above.');
      const err = readField(f, text, s);
      if (err) return ctx.reply(`${err}`, f.field_key === 'surname' ? SURNAME_KB : undefined);
      return advance(ctx, s);
    }
    if (s.flow === 'bulk') {
      const existing = new Set((await db.query(`SELECT fingerprint FROM listings WHERE status<>'rejected'`)).rows.map((r) => r.fingerprint));
      const v = bulk.validateRows(bulk.parseRows(text), await listings.activeRules(), existing);
      s.bulk = v;
      const bad = v.invalid.slice(0, 5).map((r) => `row ${r.row}: ${r.errors.join(', ')}`).join('\n');
      return ctx.reply(`Valid: ${v.summary.valid} · Invalid: ${v.summary.invalid}${bad ? `\n${bad}` : ''}`, v.valid.length ? Markup.inlineKeyboard([[Markup.button.callback(`Submit ${v.valid.length} valid`, 'bulk_confirm'), Markup.button.callback('Cancel', 'sell_cancel')]]) : undefined);
    }
    if (s.flow === 'wd' && s.step === 'wd_amount') {
      const amount = Number(text);
      if (!(amount > 0)) return ctx.reply('Please enter a valid amount, for example 500.');
      const fee = Number(await db.getSetting('withdrawal_fee', 0)); const g = await features.gstSettings();
      const gst = g.onWithdrawal ? features.gstOf(amount, g.percent) : 0; const net = features.round2(amount - fee - gst);
      if (!(net > 0)) return ctx.reply('That amount is too small after fee and GST.');
      s.amount = amount; s.step = 'wd_confirm';
      return ctx.reply(`<b>Withdrawal summary</b>\nAmount: ${inr(amount)}\nFee: ${inr(fee)}\nGST ${g.onWithdrawal ? g.percent : 0}%: ${inr(gst)}\n<b>You receive: ${inr(net)}</b>`, { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback('Confirm', 'wd_ok'), Markup.button.callback('Cancel', 'wd_no')]]) });
    }
    return next();
  });

  bot.catch((e, ctx) => { console.error('[seller]', e); ctx.reply('Something went wrong. Please try again.').catch(() => {}); });
  return bot;
}

function start(app) {
  const bot = createBot();
  let handle = null;
  common.launch(bot, 'seller', app, config.bots.sellerToken, COMMANDS).then((h) => { handle = h; }).catch((e) => console.error('[seller] launch failed:', e.message));
  return { stop: async (sig) => handle && handle.stop(sig) };
}
module.exports = { createBot, start };
