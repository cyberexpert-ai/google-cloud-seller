const { MENU, Markup, cancelRow } = require('../keyboards');
const { setState, getState, clear, show, fail, ack, HTML } = require('../state');
const { query } = require('../../backend/db');
const settings = require('../../backend/services/settings');
const support = require('../../backend/services/support');
const auth = require('../../backend/services/auth');
const { esc, fmtDate } = require('../../backend/services/util');
const v = require('../../backend/validators');

async function helpMenu(ctx) {
  const sup = await settings.get('support_username');
  return show(ctx, `<b>Help</b>\n\nHow can we help?\n\nFor account or payment problems, contact @${esc(sup)}. We will never ask for your Google password, OTP, 2FA codes, recovery codes or keys.`, Markup.inlineKeyboard([
    [Markup.button.callback('Frequently Asked Questions', 'help:faq')],
    [Markup.button.callback('My Profile', 'help:profile'), Markup.button.callback('My Activity', 'help:activity')],
    [Markup.button.callback('Notification Settings', 'help:notif')],
    [Markup.button.callback('Send Feedback', 'help:feedback')],
  ]));
}

async function manageMenu(ctx) {
  const { rows } = await query('SELECT slug, title FROM tutorials ORDER BY position');
  return show(ctx, '<b>Manage</b>\n\nTutorials and guides:', Markup.inlineKeyboard([
    ...rows.map((t) => [Markup.button.callback(t.title, `man:${t.slug}`)]),
    [Markup.button.url('Support', `https://t.me/${require('../../config').supportUsername}`)],
  ]));
}

async function tutorial(ctx, slug) {
  const { rows: [t] } = await query('SELECT * FROM tutorials WHERE slug=$1', [slug]);
  if (!t) return ctx.reply('Tutorial not found.');
  for (const img of (t.image_urls || []).slice(0, 3)) await ctx.replyWithPhoto(img).catch(() => {});
  const btns = [];
  if (t.video_url) btns.push([Markup.button.url('Watch Video Tutorial', t.video_url)]);
  btns.push([Markup.button.callback('Back', 'man:home')]);
  const body = `<b>${esc(t.title)}</b>\n\n${esc(t.description)}\n\n${esc(t.instructions)}`.slice(0, 4000);
  return ctx.reply(body, { ...HTML, ...Markup.inlineKeyboard(btns) });
}

async function notifMenu(ctx) {
  const p = ctx.state.user.notify_prefs || {};
  const on = (k) => (p[k] === false ? 'Off' : 'On');
  return show(ctx, '<b>Notification Settings</b>\n\nTap to switch on or off. Payment and security messages about your own listings are sent through "Listing and payment updates".', Markup.inlineKeyboard([
    [Markup.button.callback(`Listing and payment updates: ${on('status')}`, 'np:status')],
    [Markup.button.callback(`Referral updates: ${on('referrals')}`, 'np:referrals')],
    [Markup.button.callback(`Announcements: ${on('announcements')}`, 'np:announcements')],
  ]));
}

module.exports = (bot) => {
  bot.hears(MENU.help, async (ctx) => { await clear(ctx); await helpMenu(ctx).catch((e) => fail(ctx, e)); });
  bot.hears(MENU.manage, async (ctx) => { await clear(ctx); await manageMenu(ctx).catch((e) => fail(ctx, e)); });
  bot.action('man:home', async (ctx) => { await ack(ctx); await manageMenu(ctx).catch((e) => fail(ctx, e)); });
  bot.action(/^man:([\w-]+)$/, async (ctx) => { await ack(ctx); if (ctx.match[1] !== 'home') await tutorial(ctx, ctx.match[1]).catch((e) => fail(ctx, e)); });

  bot.action('help:faq', async (ctx) => {
    await ack(ctx);
    const max = await settings.get('max_listing_age_days');
    await show(ctx, `<b>FAQ</b>\n\n<b>Do you need my Google password?</b>\nNo. Never share passwords, OTP codes, 2FA keys, recovery codes or API keys with anyone.\n\n<b>Which services are eligible?</b>\nServices no older than ${max} day(s) at the time of submission.\n\n<b>How is the price decided?</b>\nEvery eligible listing in the same service type gets the same configured price. You see it before you confirm.\n\n<b>When do I get paid?</b>\nApproved earnings are on hold until payment is completed, then move to your available balance. Withdraw by bank or UPI.\n\n<b>Why was my listing rejected?</b>\nYou receive the reason in the notification. You can submit a corrected listing if eligible.`, Markup.inlineKeyboard([[Markup.button.callback('Back', 'help:home')]]));
  });
  bot.action('help:home', async (ctx) => { await ack(ctx); await helpMenu(ctx).catch((e) => fail(ctx, e)); });
  bot.action('help:profile', async (ctx) => {
    await ack(ctx);
    const u = ctx.state.user;
    const { rows: [c] } = await query('SELECT count(*)::int AS n FROM listings WHERE user_id=$1', [u.id]);
    await show(ctx, `<b>My Profile</b>\n\nName: ${esc(u.first_name || '-')}\nUsername: ${u.username ? '@' + esc(u.username) : '-'}\nTelegram ID: <code>${u.telegram_id}</code>\nAccount status: ${u.status}\nMember since: ${fmtDate(u.created_at).slice(0, 10)}\nTotal listings: ${c.n}`, Markup.inlineKeyboard([[Markup.button.callback('Back', 'help:home')]]));
  });
  bot.action('help:activity', async (ctx) => {
    await ack(ctx);
    const { rows } = await query('SELECT action, created_at FROM user_activity WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10', [ctx.state.user.id]);
    await show(ctx, `<b>Recent Activity</b>\n\n${rows.map((r) => `${fmtDate(r.created_at)} - ${esc(r.action.replace(/_/g, ' '))}`).join('\n') || 'No activity yet.'}`, Markup.inlineKeyboard([[Markup.button.callback('Back', 'help:home')]]));
  });
  bot.action('help:notif', async (ctx) => { await ack(ctx); await notifMenu(ctx); });
  bot.action(/^np:(status|referrals|announcements)$/, async (ctx) => {
    await ack(ctx);
    const k = ctx.match[1];
    const p = { status: true, referrals: true, announcements: true, ...(ctx.state.user.notify_prefs || {}) };
    p[k] = !p[k];
    await query('UPDATE users SET notify_prefs=$2 WHERE id=$1', [ctx.state.user.id, JSON.stringify(p)]);
    ctx.state.user.notify_prefs = p;
    await notifMenu(ctx);
  });
  bot.action('help:feedback', async (ctx) => { await ack(ctx); await setState(ctx, { flow: 'feedback' }); await ctx.reply('Send your feedback or suggestion in one message.', Markup.inlineKeyboard([cancelRow()])); });

  // Website: one-time login link
  bot.hears(MENU.website, async (ctx) => {
    await clear(ctx);
    const base = await settings.get('website_url');
    if (!base) return ctx.reply('The website is not available yet.');
    const code = await auth.createLoginCode(ctx.state.user.id);
    return ctx.reply('Your account works on the website too: same listings, same balance. The sign-in link below works once and expires in 5 minutes.', Markup.inlineKeyboard([
      [Markup.button.url('Open Website (auto sign-in)', `${base}/login.html?code=${code}`)],
      [Markup.button.url('Website Home', base)],
    ]));
  });

  // Support
  bot.hears(MENU.support, async (ctx) => {
    await clear(ctx);
    const sup = await settings.get('support_username');
    return ctx.reply(`Need help? Contact @${sup} or open a support ticket here.\n\nNever send passwords, OTP/2FA codes or keys to anyone, including support.`, Markup.inlineKeyboard([
      [Markup.button.url('Open Support Bot', `https://t.me/${sup}`)],
      [Markup.button.callback('Create Ticket', 'sup:new'), Markup.button.callback('My Tickets', 'sup:list')],
    ]));
  });
  bot.action('sup:new', async (ctx) => { await ack(ctx); await setState(ctx, { flow: 'ticket' }); await ctx.reply('Describe your problem in one message. The first line becomes the subject.', Markup.inlineKeyboard([cancelRow()])); });
  bot.action('sup:list', async (ctx) => {
    await ack(ctx);
    const rows = await support.listTickets(ctx.state.user.id);
    await ctx.reply(rows.slice(0, 8).map((t) => `#${t.ticket_no} - ${esc(t.subject)} (${t.status})`).join('\n') || 'You have no tickets.');
  });
};

module.exports.handleFeedback = async (ctx) => {
  const t = v.text(ctx.message.text);
  if (t.length < 3 || t.length > 1000) return ctx.reply('Feedback must be 3-1000 characters.');
  await query('INSERT INTO feedback(user_id, message) VALUES($1,$2)', [ctx.state.user.id, t]);
  await clear(ctx);
  return ctx.reply('Thank you for your feedback.');
};
module.exports.handleTicket = async (ctx) => {
  try {
    const t = v.text(ctx.message.text);
    const subject = t.split('\n')[0].slice(0, 80);
    const ticket = await support.createTicket(ctx.state.user.id, subject.length < 3 ? 'Support request' : subject, t);
    await clear(ctx);
    return ctx.reply(`Ticket #${ticket.ticket_no} created. You will get the reply here.`);
  } catch (e) { return fail(ctx, e); }
};
