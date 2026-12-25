'use strict';
// Send-only "notifier" bot: posts withdrawal/sign-up announcements to Telegram channels.
// It never receives updates (no polling, no webhook), so it cannot conflict with the other bots.
const fs = require('fs');
const config = require('../../config');
const db = require('../db');
const brand = require('./brand');

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const day = (d) => new Date(d || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dayTime = (d) => new Date(d || Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });

function withdrawalMessage({ orderId, name, amount, method, date, team }) {
  return [
    '📅 <b>New Successful Withdrawal</b>', '',
    `💳 <b>Order ID:</b> <b>${esc(orderId)}</b>`,
    `👤 <b>Name:</b> <b>${esc(name)}</b>`,
    `💰 <b>Amount:</b> <b>${esc(inr(amount))}</b>`,
    `🏦 <b>Withdrawal type:</b> <b>${esc(String(method).toUpperCase() === 'UPI' ? 'UPI' : 'Bank')}</b>`,
    `🗓 <b>Withdrawal date:</b> <b>${esc(day(date))}</b>`, '',
    'Best regards,', `<b>${esc(team)}</b>`,
  ].join('\n');
}
function signupMessage({ name, email, provider, at, site }) {
  return ['🆕 <b>New user joined</b>', '', `👤 <b>Name:</b> ${esc(name)}`, `📧 <b>Email:</b> ${esc(email)}`, `🔐 <b>Sign-up method:</b> ${esc(provider)}`,
    `🕒 <b>Time:</b> ${esc(dayTime(at))}`, `🌐 <b>Site:</b> ${esc(site)}`].join('\n');
}

async function call(method, fields, file) {
  const token = config.notifier.token;
  if (!token) return { skipped: true };
  let res;
  if (file) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    fd.append(file.field, new Blob([file.buffer]), file.name);
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: fd });
  } else {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fields) });
  }
  const j = await res.json().catch(() => ({}));
  if (!j.ok) throw new Error(`notifier bot: ${j.description || res.status}`);
  return j.result;
}

async function channelFor(kind) {
  const key = kind === 'withdrawal' ? 'withdrawal_channel_id' : 'signup_channel_id';
  const fromSettings = await db.getSetting(key, '');
  return String(fromSettings || (kind === 'withdrawal' ? config.notifier.withdrawalChannel : config.notifier.signupChannel) || '');
}

async function post(kind, text, photoFile) {
  const chat = await channelFor(kind);
  if (!config.notifier.token || !chat) { console.warn(`[notifier] ${kind} post skipped: NOTIFIER_BOT_TOKEN or the ${kind} channel id is not set`); return { skipped: true }; }
  if (photoFile) {
    try { return await call('sendPhoto', { chat_id: chat, caption: text, parse_mode: 'HTML' }, { field: 'photo', buffer: fs.readFileSync(photoFile), name: 'payment.jpg' }); } catch (e) {
      if (!/photo|file|image/i.test(e.message)) throw e; // fall back to text if only the photo was the problem
    }
  }
  return call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true });
}

/** Job handler: announce a paid withdrawal exactly once. */
async function announceWithdrawal(withdrawalId) {
  const w = (await db.query(`SELECT w.*, u.full_name, b.method FROM withdrawals w JOIN users u ON u.id=w.user_id JOIN bank_accounts b ON b.id=w.bank_account_id WHERE w.id=$1`, [withdrawalId])).rows[0];
  if (!w || w.status !== 'paid' || w.channel_posted) return;
  const b = await brand.get();
  const text = withdrawalMessage({ orderId: w.order_id || w.withdrawal_code, name: String(w.full_name || '').trim().split(/\s+/)[0] || 'User', amount: w.amount, method: w.method, date: w.paid_at, team: b.team });
  const attach = (await db.getSetting('channel_attach_proof', true)) !== false && w.proof_path;
  const r = await post('withdrawal', text, attach ? require('./proofs').fileFor(w.proof_path) : null);
  if (!r.skipped) await db.query('UPDATE withdrawals SET channel_posted=true WHERE id=$1', [w.id]);
}
async function announceSignup(userId) {
  const u = (await db.query('SELECT full_name,email,auth_provider,created_at FROM users WHERE id=$1', [userId])).rows[0];
  if (!u) return;
  const b = await brand.get();
  await post('signup', signupMessage({ name: u.full_name, email: u.email, provider: u.auth_provider === 'google.com' ? 'Google' : 'Email + password', at: u.created_at, site: b.name }));
}

module.exports = { withdrawalMessage, signupMessage, announceWithdrawal, announceSignup, post };
