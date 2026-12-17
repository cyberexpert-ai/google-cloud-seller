const fs = require('fs');
const { Markup, pager } = require('../keyboards');
const { setState, getState, clear, show, fail, ack, HTML } = require('../state');
const { query } = require('../../backend/db');
const admin = require('../../backend/services/admin');
const listings = require('../../backend/services/listings');
const wallet = require('../../backend/services/wallet');
const users = require('../../backend/services/users');
const broadcast = require('../../backend/services/broadcast');
const settings = require('../../backend/services/settings');
const channels = require('../../backend/services/channels');
const attachments = require('../../backend/services/attachments');
const { AppError } = require('../../backend/errors');
const { LISTING, WITHDRAWAL } = require('../../backend/services/labels');
const { esc, money, fmtDate } = require('../../backend/services/util');
const v = require('../../backend/validators');

const back = (to = 'adm:home') => [Markup.button.callback('Back', to)];
const cancel = [Markup.button.callback('Cancel', 'flow:cancel')];

const panel = (ctx) => show(ctx, '<b>Admin Panel</b>', Markup.inlineKeyboard([
  [Markup.button.callback('Dashboard', 'adm:stats'), Markup.button.callback('Pending Listings', 'adm:ls:pending:1')],
  [Markup.button.callback('Withdrawals', 'adm:ws:open:1'), Markup.button.callback('Users', 'adm:us')],
  [Markup.button.callback('Broadcast', 'adm:bc'), Markup.button.callback('Reports', 'adm:rep:daily')],
  [Markup.button.callback('Settings', 'adm:set'), Markup.button.callback('Channels', 'adm:ch')],
  [Markup.button.callback('Pricing', 'adm:pr'), Markup.button.callback('Sync Status', 'adm:sync')],
]));

async function stats(ctx) {
  const s = await admin.stats();
  return show(ctx, `<b>Dashboard</b>\n\nTotal Users: ${s.total_users} (active 7d: ${s.active_users_7d})\nListings: ${s.total_listings} | Pending: ${s.pending_listings} | Approved: ${s.approved_listings} | Paid: ${s.paid_listings} | Rejected: ${s.rejected_listings}\nTotal Earnings: ${money(s.total_earnings)}\nTotal Withdrawn: ${money(s.total_withdrawn)}\nPending Withdrawals: ${s.pending_withdrawals} (${money(s.pending_withdrawal_amount)})\nReferral Rewards: paid ${money(s.referral_rewards_paid)}, pending ${money(s.referral_rewards_pending)}\nToday: ${s.new_users_today} new users, ${s.listings_today} listings`, Markup.inlineKeyboard([back()]));
}

async function listingList(ctx, status, page) {
  const r = await listings.search(status === 'pending' ? { status: 'pending', page, pageSize: 6 } : { exactStatus: status, page, pageSize: 6 });
  return show(ctx, `<b>Listings: ${status}</b> (${r.total})`, Markup.inlineKeyboard([
    ...r.items.map((l) => [Markup.button.callback(`${l.listing_code} ${l.project_name}`.slice(0, 55), `adm:l:${l.id}`)]),
    pager(`adm:ls:${status}`, page, r.total, 6),
    [Markup.button.callback('Pending', 'adm:ls:pending:1'), Markup.button.callback('Approved', 'adm:ls:approved:1')],
    back(),
  ].filter((x) => x.length)));
}

async function listingDetail(ctx, id) {
  const { row: l, attachments: att } = await listings.getOne(id);
  const p = listings.present(l);
  const text = `<b>${p.code}</b> - ${LISTING[l.status]}\n\nUser: ${l.telegram_id}${l.username ? ' @' + esc(l.username) : ''}\nProject: ${esc(p.project_name)}\nType: ${esc(p.category)}\nCreated: ${p.creation_date} (${p.age_days}d)\nSource: ${p.source}, ${p.type}\nDescription: ${esc(p.description)}\nDetails: ${esc(p.details)}\nExpected amount: ${money(p.expected_amount)}${p.payment_amount != null ? `\nApproved amount: ${money(p.payment_amount)}` : ''}${p.rejection_reason ? `\nRejection: ${esc(p.rejection_reason)}` : ''}`;
  if (att[0]) {
    const { rows: [a] } = await query('SELECT * FROM listing_attachments WHERE id=$1', [att[0].id]);
    const f = attachments.fullPath(a);
    if (fs.existsSync(f)) await ctx.replyWithPhoto({ source: fs.createReadStream(f) }).catch(() => {});
  }
  const open = ['pending_review', 'under_review'].includes(l.status);
  const kb = [];
  if (l.status === 'pending_review') kb.push([Markup.button.callback('Mark Under Review', `adm:la:review:${l.id}`)]);
  if (open) {
    if (p.expected_amount > 0) kb.push([Markup.button.callback(`Approve (${money(p.expected_amount)})`, `adm:la:approve:${l.id}`)]);
    kb.push([Markup.button.callback('Approve with Amount', `adm:lf:approve:${l.id}`)]);
    kb.push([Markup.button.callback('Reject', `adm:lf:reject:${l.id}`), Markup.button.callback('Request Info', `adm:lf:request_info:${l.id}`)]);
  }
  if (l.status === 'approved') kb.push([Markup.button.callback('Mark Payment Completed', `adm:la:pay:${l.id}`)]);
  kb.push(back('adm:ls:pending:1'));
  return ctx.reply(text, { ...HTML, ...Markup.inlineKeyboard(kb) });
}

async function withdrawalList(ctx, status, page) {
  let rows = await admin.listWithdrawals(status === 'open' ? undefined : status);
  if (status === 'open') rows = rows.filter((w) => ['pending', 'processing', 'approved'].includes(w.status));
  const slice = rows.slice((page - 1) * 6, page * 6);
  return show(ctx, `<b>Withdrawals: ${status}</b> (${rows.length})`, Markup.inlineKeyboard([
    ...slice.map((w) => [Markup.button.callback(`${money(w.amount)} ${w.status} ${w.telegram_id}`, `adm:w:${w.id}`)]),
    pager(`adm:ws:${status}`, page, rows.length, 6), [Markup.button.callback('Open', 'adm:ws:open:1'), Markup.button.callback('Paid', 'adm:ws:paid:1'), Markup.button.callback('Rejected', 'adm:ws:rejected:1')], back(),
  ].filter((x) => x.length)));
}

async function withdrawalDetail(ctx, id) {
  const w = await admin.withdrawalDetail(id, ctx.from.id);
  const d = w.details;
  const lines = d.method === 'bank' ? [`Holder: ${esc(d.holder_name)}`, `Bank: ${esc(d.bank_name)}`, `Account: <code>${esc(d.account_number)}</code>`, `IFSC: <code>${esc(d.ifsc)}</code>`] : [`Holder: ${esc(d.holder_name)}`, `UPI: <code>${esc(d.upi_id)}</code>`];
  const kb = [];
  if (w.status === 'pending') kb.push([Markup.button.callback('Mark Processing', `adm:wa:process:${w.id}`)]);
  if (['pending', 'processing'].includes(w.status)) kb.push([Markup.button.callback('Approve', `adm:wa:approve:${w.id}`)]);
  if (['approved', 'processing'].includes(w.status)) kb.push([Markup.button.callback('Mark Paid (add reference)', `adm:wf:pay:${w.id}`)]);
  if (['pending', 'processing', 'approved'].includes(w.status)) kb.push([Markup.button.callback('Reject', `adm:wf:reject:${w.id}`)]);
  kb.push(back('adm:ws:open:1'));
  return ctx.reply(`<b>Withdrawal ${WITHDRAWAL[w.status]}</b>\nUser: ${w.telegram_id}\nAmount: ${money(w.amount)} | Fee: ${money(w.fee)} | Pay: <b>${money(w.net_amount)}</b>\n${lines.join('\n')}${w.payment_reference ? `\nReference: ${esc(w.payment_reference)}` : ''}\nRequested: ${fmtDate(w.created_at)}`, { ...HTML, ...Markup.inlineKeyboard(kb) });
}

async function userProfile(ctx, id) {
  const d = await admin.userDetail(id);
  const u = d.user, w = d.wallet;
  const kb = [
    [u.status === 'active' ? Markup.button.callback('Suspend', `adm:uf:suspended:${u.id}`) : Markup.button.callback('Unban / Reactivate', `adm:ua:active:${u.id}`), Markup.button.callback('Ban', `adm:uf:banned:${u.id}`)],
    [Markup.button.callback('Adjust Balance', `adm:adj:${u.id}`), Markup.button.callback('Send Message', `adm:umsg:${u.id}`)], back('adm:us'),
  ];
  return ctx.reply(`<b>User ${u.telegram_id}</b>${u.username ? ' @' + esc(u.username) : ''}\nName: ${esc(u.first_name || '-')}\nStatus: ${u.status}${u.status_reason ? ' (' + esc(u.status_reason) + ')' : ''}\nJoined: ${fmtDate(u.created_at)}\nListings: ${d.listings.length}\nAvailable: ${money(w?.available)} | Hold: ${money(w?.hold)} | Withdrawn: ${money(w?.withdrawn)}\nStatus changes: ${d.status_history.length}\nLatest listings:\n${d.listings.slice(0, 5).map((l) => `${l.listing_code} ${LISTING[l.status]}`).join('\n') || '-'}`, { ...HTML, ...Markup.inlineKeyboard(kb) });
}

async function flowPrompt(ctx, st, text) { await setState(ctx, st); return ctx.reply(text, Markup.inlineKeyboard([cancel])); }

function extractContent(m) {
  if (m.photo) return { contentType: 'photo', mediaRef: m.photo[m.photo.length - 1].file_id, text: m.caption || '' };
  if (m.video) return { contentType: 'video', mediaRef: m.video.file_id, text: m.caption || '' };
  if (m.document) return { contentType: 'document', mediaRef: m.document.file_id, text: m.caption || '' };
  if (m.text) return { contentType: 'text', mediaRef: null, text: m.text };
  return null;
}

async function handleAdminFlow(ctx, st) {
  if (!ctx.state.isAdmin) { await clear(ctx); return ctx.reply('Not allowed.'); }
  const m = ctx.message;
  const txt = (m.text || '').trim();
  const adminTg = ctx.from.id;
  try {
    switch (st.op) {
      case 'search_user': {
        const rows = await admin.searchUsers(txt);
        await clear(ctx);
        if (!rows.length) return ctx.reply('No users found.');
        if (rows.length === 1) return userProfile(ctx, rows[0].id);
        return ctx.reply('Select a user:', Markup.inlineKeyboard(rows.slice(0, 10).map((u) => [Markup.button.callback(`${u.telegram_id} ${u.username ? '@' + u.username : u.first_name || ''}`.slice(0, 55), `adm:u:${u.id}`)])));
      }
      case 'listing_action': {
        const a = st.action;
        const args = a === 'approve' ? { amount: txt } : a === 'reject' ? { reason: txt } : { note: txt };
        await listings.adminAction(st.id, a, { ...args, adminTg });
        await clear(ctx);
        return ctx.reply(`Done: ${a.replace('_', ' ')}. The user was notified.`);
      }
      case 'wd_action': {
        await wallet.adminWithdrawalAction(st.id, st.action, { reference: txt, reason: txt, adminTg });
        await clear(ctx);
        return ctx.reply(`Done: withdrawal ${st.action}. The user was notified.`);
      }
      case 'user_status': {
        await users.setStatus(st.id, st.status, txt, adminTg);
        await clear(ctx);
        return ctx.reply(`User is now ${st.status}.`);
      }
      case 'adjust': {
        const mm = txt.match(/^([+-]?\d+(?:\.\d{1,2})?)\s+(.{3,})$/);
        if (!mm) return ctx.reply('Format: +500 reason   or   -100 reason');
        const w = await wallet.adminAdjust(st.id, Number(mm[1]), mm[2], adminTg);
        await clear(ctx);
        return ctx.reply(`Done. Available balance is now ${money(w.available)}.`);
      }
      case 'bc_content': {
        const c = extractContent(m);
        if (!c) return ctx.reply('Send text, a photo, a video or a document.');
        await setState(ctx, { flow: 'adm', op: 'bc_buttons', kind: st.kind, target: st.target, content: c });
        return ctx.reply('Send inline buttons, one per line, as:\nLabel | https://link\n\nOr send "skip".', Markup.inlineKeyboard([cancel]));
      }
      case 'bc_buttons': {
        const buttons = /^skip$/i.test(txt) ? [] : txt.split('\n').map((l) => { const [t, u] = l.split('|').map((x) => x.trim()); return { text: t, url: u }; });
        const b = await broadcast.create({ adminTg, kind: st.kind, targetUserId: st.target || null, buttons, ...st.content });
        const pv = await broadcast.preview(b.id);
        await clear(ctx);
        return ctx.reply(`<b>Confirm broadcast</b>\n\nType: ${st.kind === 'all' ? 'All users' : 'Individual user'}\nContent: ${b.content_type}\nRecipients: <b>${pv.recipients}</b>\n\n${esc((b.text || '').slice(0, 300))}`, { ...HTML, ...Markup.inlineKeyboard([[Markup.button.callback('Send Now', `adm:bcgo:${b.id}`)], [Markup.button.callback('Cancel', `adm:bcno:${b.id}`)]]) });
      }
      default: await clear(ctx); return null;
    }
  } catch (e) { return fail(ctx, e); }
}

module.exports = (bot) => {
  const guard = (fn) => async (ctx) => { if (!ctx.state.isAdmin) return ack(ctx, 'Not allowed'); await ack(ctx); return fn(ctx).catch((e) => fail(ctx, e)); };

  // Server-side check on every entry point; hidden buttons are never the security boundary.
  bot.command('superadmin', async (ctx) => { if (!ctx.state.isAdmin) return; await clear(ctx); await panel(ctx); });

  bot.action(/^adm:(.+)$/, guard(async (ctx) => {
    const [a, b, c, d] = ctx.match[1].split(':');
    switch (a) {
      case 'home': return panel(ctx);
      case 'stats': return stats(ctx);
      case 'ls': return listingList(ctx, b, Number(c));
      case 'l': return listingDetail(ctx, b);
      case 'la': await listings.adminAction(c, b, { adminTg: ctx.from.id }); return ctx.reply(`Done: ${b.replace('_', ' ')}.`);
      case 'lf': return flowPrompt(ctx, { flow: 'adm', op: 'listing_action', action: b, id: c }, b === 'approve' ? 'Send the payment amount (number).' : b === 'reject' ? 'Send the rejection reason (shown to the user).' : 'Describe what information is needed (shown to the user).');
      case 'ws': return withdrawalList(ctx, b, Number(c));
      case 'w': return withdrawalDetail(ctx, b);
      case 'wa': await wallet.adminWithdrawalAction(c, b, { adminTg: ctx.from.id }); return ctx.reply(`Done: withdrawal ${b}.`);
      case 'wf': return flowPrompt(ctx, { flow: 'adm', op: 'wd_action', action: b, id: c }, b === 'pay' ? 'Send the payment reference (UTR / transaction ID).' : 'Send the rejection reason (shown to the user).');
      case 'us': return flowPrompt(ctx, { flow: 'adm', op: 'search_user' }, 'Send a Telegram ID or username (or "." to list recent users).');
      case 'u': return userProfile(ctx, b);
      case 'ua': await users.setStatus(c, b, '', ctx.from.id); return ctx.reply('User reactivated.');
      case 'uf': return flowPrompt(ctx, { flow: 'adm', op: 'user_status', status: b, id: c }, `Send the reason to ${b === 'banned' ? 'ban' : 'suspend'} this user.`);
      case 'adj': return flowPrompt(ctx, { flow: 'adm', op: 'adjust', id: b }, 'Send: +amount reason  or  -amount reason  (reason is saved in the audit log).');
      case 'umsg': return flowPrompt(ctx, { flow: 'adm', op: 'bc_content', kind: 'individual', target: b }, 'Send the message (text, photo, video or document).');
      case 'bc': return show(ctx, '<b>Broadcast</b>', Markup.inlineKeyboard([[Markup.button.callback('Broadcast to All Users', 'adm:bca')], [Markup.button.callback('Individual User Message', 'adm:us')], back()]));
      case 'bca': return flowPrompt(ctx, { flow: 'adm', op: 'bc_content', kind: 'all' }, 'Send the broadcast (text, photo, video or document).');
      case 'bcgo': { const r = await broadcast.start(b, ctx.from.id); return ctx.reply(`Broadcast started to ${r.total} recipient(s). You will get a summary when it finishes.`); }
      case 'bcno': await broadcast.cancel(b); return ctx.reply('Broadcast cancelled.');
      case 'rep': { const rows = await admin.report(b); return show(ctx, `<b>${b === 'monthly' ? 'Monthly' : 'Daily'} Report</b>\n\n<code>${rows.slice(0, 14).map((r) => `${r.period} u${r.new_users} l${r.listings} ok${r.approved} paid${r.withdrawals_paid}`).join('\n')}</code>\nu=new users, l=listings, ok=approved, paid=withdrawals paid`, Markup.inlineKeyboard([[Markup.button.callback('Daily', 'adm:rep:daily'), Markup.button.callback('Monthly', 'adm:rep:monthly')], back()])); }
      case 'set': { const s = await settings.getAll(); return show(ctx, `<b>Settings</b>\nChange with: <code>/set key value</code>\n\n${Object.entries(s).map(([k, val]) => `${k} = ${esc(String(val))}`).join('\n')}`, Markup.inlineKeyboard([back()])); }
      case 'ch': { const rows = (await query('SELECT * FROM mandatory_channels ORDER BY position')).rows; return show(ctx, `<b>Mandatory channels</b>\nAdd: <code>/addchannel @username | Title | https://t.me/username</code>\nEnforcement: <code>/set channels_enforced true|false</code>\n\n${rows.map((r) => `${r.title} (${esc(r.chat_ref)}) ${r.active ? '' : '[disabled]'}`).join('\n') || 'None yet.'}`, Markup.inlineKeyboard([...rows.map((r) => [Markup.button.callback(`Remove ${r.title}`.slice(0, 50), `adm:chd:${r.id}`)]), back()])); }
      case 'chd': await channels.remove(b, ctx.from.id); return ctx.reply('Channel removed.');
      case 'pr': { const rules = await admin.pricingRules(); return show(ctx, `<b>Pricing</b>\nSet: <code>/setprice Category | minAge-maxAge | basePrice | reduction% | bonus</code>\n\n${rules.map((r) => `${esc(r.category)} ${r.min_age_days}-${r.max_age_days}d: ${money(r.base_price)} -${r.reduction_percent}% +${money(r.bonus)}`).join('\n')}`, Markup.inlineKeyboard([back()])); }
      case 'sync': { const s = await admin.syncStatus(); return show(ctx, `<b>Sync status</b>\n<code>${esc(JSON.stringify(s, null, 1)).slice(0, 3500)}</code>`, Markup.inlineKeyboard([back()])); }
      default: return null;
    }
  }));

  const onlyAdmin = (fn) => async (ctx) => { if (!ctx.state.isAdmin) return; try { await fn(ctx); } catch (e) { await fail(ctx, e); } };
  bot.command('set', onlyAdmin(async (ctx) => {
    const [, key, ...rest] = ctx.message.text.split(/\s+/);
    if (!key || !rest.length) return ctx.reply('Usage: /set key value');
    const val = await settings.set(key, rest.join(' '));
    await require('../../backend/services/audit').log(null, { adminTg: ctx.from.id, action: 'setting_update', targetType: 'setting', targetId: key, details: { value: val } });
    return ctx.reply(`${key} = ${val}`);
  }));
  bot.command('addchannel', onlyAdmin(async (ctx) => {
    const [ref, title, url] = ctx.message.text.replace(/^\/addchannel\s*/, '').split('|').map((s) => s.trim());
    const c = await channels.add({ chat_ref: ref, title, url, adminTg: ctx.from.id });
    return ctx.reply(`Added ${c.title}. Make sure the bot is an administrator of the channel so membership can be verified.`);
  }));
  bot.command('setprice', onlyAdmin(async (ctx) => {
    const [cat, range, base, red, bonus] = ctx.message.text.replace(/^\/setprice\s*/, '').split('|').map((s) => s.trim());
    const [min, max] = (range || '0-30').split('-');
    const r = await admin.upsertRule({ category: cat, min_age_days: min, max_age_days: max, base_price: base, reduction_percent: red || 0, bonus: bonus || 0 }, ctx.from.id);
    return ctx.reply(`Saved: ${r.category} ${r.min_age_days}-${r.max_age_days}d = ${money(r.base_price)}`);
  }));
  bot.command('reply', onlyAdmin(async (ctx) => {
    const m = ctx.message.text.match(/^\/reply\s+(\d+)\s+([\s\S]+)/);
    if (!m) return ctx.reply('Usage: /reply <ticket number> <message>');
    await require('../../backend/services/support').adminReply(m[1], m[2], ctx.from.id);
    return ctx.reply('Reply sent.');
  }));
};
module.exports.handleAdminFlow = handleAdminFlow;
