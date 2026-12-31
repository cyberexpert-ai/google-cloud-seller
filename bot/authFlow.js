'use strict';
// Email + password sign-up / sign-in inside the bot. Once a Telegram account is linked there is intentionally NO logout in the bot.
const { Markup } = require('telegraf');
const db = require('../backend/db');
const auth = require('../backend/services/auth');
const argon2 = require('argon2');
const { AppError } = require('../backend/services/wallet');

const flows = new Map(); // telegramId -> { mode, step, data, ts }
const attempts = new Map(); // telegramId -> [timestamps]
const TTL = 20 * 60 * 1000;

function limited(id) {
  const now = Date.now(); const a = (attempts.get(id) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(id, a); return a.length >= 6;
}
const hit = (id) => { const a = attempts.get(id) || []; a.push(Date.now()); attempts.set(id, a); };

const menu = () => Markup.inlineKeyboard([[Markup.button.callback('Create account', 'auth_reg'), Markup.button.callback('Log in', 'auth_login')]]);
const wipe = (ctx) => ctx.deleteMessage().catch(() => {});

async function linkTelegram(ctx, userId) {
  const mine = (await db.query('SELECT user_id FROM telegram_accounts WHERE telegram_id=$1', [ctx.from.id])).rows[0];
  if (mine) return mine.user_id === userId ? { ok: true } : { ok: false, error: 'This Telegram account is already linked to another account.' };
  try {
    await db.query('INSERT INTO telegram_accounts(user_id,telegram_id,username,first_name) VALUES ($1,$2,$3,$4)', [userId, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null]);
    return { ok: true };
  } catch (e) {
    if (e.code === '23505') return { ok: false, error: 'This account is already linked to a different Telegram account.' };
    throw e;
  }
}

function begin(ctx, mode) {
  flows.set(ctx.from.id, { mode, step: mode === 'reg' ? 'name' : 'email', data: {}, ts: Date.now() });
  return ctx.reply(mode === 'reg' ? 'Create account\nStep 1/3: send your full name.\n/cancel to stop.' : 'Log in\nStep 1/2: send your account email.\n/cancel to stop.');
}

async function finishLogin(ctx, userId, mainMenu) {
  const r = await linkTelegram(ctx, userId);
  if (!r.ok) return ctx.reply(r.error);
  flows.delete(ctx.from.id);
  return ctx.reply('You are logged in. This Telegram account stays connected to your account.', await mainMenu());
}

// Returns true if the update was consumed by the auth flow.
async function handle(ctx, { mainMenu, refOf }) {
  const id = ctx.from.id;
  if (ctx.callbackQuery) {
    const d = ctx.callbackQuery.data || '';
    if (d === 'auth_reg' || d === 'auth_login') { await ctx.answerCbQuery().catch(() => {}); await begin(ctx, d === 'auth_reg' ? 'reg' : 'login'); return true; }
    if (d === 'auth_done') {
      await ctx.answerCbQuery().catch(() => {});
      const f = flows.get(id);
      if (!f || !f.data.userId) { await ctx.reply('Session expired. Use Log in with your email and password.', menu()); return true; }
      const u = (await db.query('SELECT id,email_verified FROM users WHERE id=$1', [f.data.userId])).rows[0];
      if (!u || !u.email_verified) { await ctx.reply('Your email is not verified yet. Open the link we emailed, then tap the button again.', Markup.inlineKeyboard([[Markup.button.callback('I have verified my email', 'auth_done')]])); return true; }
      await finishLogin(ctx, u.id, mainMenu); return true;
    }
    return false;
  }
  const text = ctx.message && ctx.message.text;
  if (text === '/register') { await begin(ctx, 'reg'); return true; }
  if (text === '/login') { await begin(ctx, 'login'); return true; }
  const f = flows.get(id);
  if (!f || !text || text.startsWith('/')) return false;
  if (Date.now() - f.ts > TTL) { flows.delete(id); await ctx.reply('That took too long. Start again:', menu()); return true; }
  f.ts = Date.now();
  try {
    if (f.mode === 'reg') {
      if (f.step === 'name') { if (text.trim().length < 2) return !!(await ctx.reply('Please send your full name.')); f.data.name = text.trim().slice(0, 80); f.step = 'email'; await ctx.reply('Step 2/3: send your email address.'); return true; }
      if (f.step === 'email') { const e = text.trim().toLowerCase(); if (!auth.EMAIL_RE.test(e)) return !!(await ctx.reply('That does not look like an email. Try again.')); f.data.email = e; f.step = 'password'; await ctx.reply('Step 3/3: send a password (min 8 characters, letters and numbers). Your message is deleted right away. Never share this password with anyone.'); return true; }
      if (f.step === 'password') {
        await wipe(ctx);
        if (limited(id)) { await ctx.reply('Too many attempts. Try again in a few minutes.'); return true; }
        hit(id);
        try {
          const u = await auth.register({ fullName: f.data.name, email: f.data.email, password: text, confirmPassword: text, ref: refOf ? refOf(id) : undefined });
          f.data.userId = u.id; f.step = 'verify';
          await ctx.reply(`Account created. We emailed a verification link to ${f.data.email}. Open it, then tap the button below.`, Markup.inlineKeyboard([[Markup.button.callback('I have verified my email', 'auth_done')]]));
        } catch (e) {
          if (e instanceof AppError) { await ctx.reply(`${e.message}${e.status === 409 || e.statusCode === 409 ? '\nUse Log in instead.' : '\nSend a different password to try again.'}`, e.message.includes('registered') ? menu() : undefined); if (e.message.includes('registered')) flows.delete(id); }
          else { console.error('[bot-auth] register failed:', e.message); await ctx.reply('Something went wrong. Please try again later.'); }
        }
        return true;
      }
      return false;
    }
    if (f.step === 'email') { f.data.email = text.trim().toLowerCase(); f.step = 'password'; await ctx.reply('Step 2/2: send your password. Your message is deleted right away.'); return true; }
    if (f.step === 'password') {
      await wipe(ctx);
      if (limited(id)) { await ctx.reply('Too many attempts. Try again in 15 minutes.'); return true; }
      hit(id);
      const u = (await db.query('SELECT id,password_hash,status,email_verified FROM users WHERE lower(email)=lower($1)', [f.data.email])).rows[0];
      const ok = u && await argon2.verify(u.password_hash, text).catch(() => false);
      if (!ok) { flows.delete(id); await ctx.reply('Invalid email or password.', menu()); return true; }
      if (u.status === 'banned' || u.status === 'suspended') { flows.delete(id); await ctx.reply(`Account ${u.status}. Contact support.`); return true; }
      if (!u.email_verified) { await ctx.reply('Verify your email first (open the link we emailed), then log in again.', menu()); flows.delete(id); return true; }
      await finishLogin(ctx, u.id, mainMenu); return true;
    }
  } catch (e) { console.error('[bot-auth]', e.message); await ctx.reply('Something went wrong. Please try again.'); }
  return true;
}

const cancel = (id) => flows.delete(id);
module.exports = { handle, menu, cancel, begin };
