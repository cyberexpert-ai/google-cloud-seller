'use strict';
// WhatsApp Cloud API integration. Completely inactive (and invisible on the website) unless the environment variables are set:
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET   (+ optional WHATSAPP_BUSINESS_NUMBER)
// Users link their WhatsApp number with a one-time code made on the website, then can check balance, see listings,
// create a listing (screenshot sent as a picture), contact support and unlink. Nothing secret is ever sent over WhatsApp.
const crypto = require('crypto');
const db = require('../db');
const config = require('../../config');
const brand = require('./brand');
const listings = require('./listings');
const bulk = require('./bulk');
const features = require('./features');
const { AppError } = require('./wallet');

const W = config.whatsapp;
const configured = () => Boolean(W.token && W.phoneNumberId && W.verifyToken && W.appSecret);
async function enabled() { return configured() && (await db.getSetting('whatsapp_enabled', true)) !== false; }
const GRAPH = () => `https://graph.facebook.com/${W.graphVersion}`;

async function graph(pathname, init = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${GRAPH()}${pathname}`, { ...init, signal: ctrl.signal, headers: { Authorization: `Bearer ${W.token}`, ...(init.headers || {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || `WhatsApp API error ${r.status}`);
    return j;
  } finally { clearTimeout(t); }
}
/** Send a text message. Returns {ok, error?} and never throws (a failed WhatsApp message must not break a request). */
async function sendText(to, body) {
  if (!configured()) return { ok: false, error: 'WhatsApp is not configured' };
  try {
    const name = (await brand.get()).name;
    await graph(`/${W.phoneNumberId}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: brand.apply(String(body), name).slice(0, 4000) } }) });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}
/** The website logo (set by the admin) as a picture. WhatsApp only shows PNG/JPEG, so an SVG logo falls back to /assets/logo-512.png. */
async function logoUrl() {
  const b = await brand.get();
  const raster = /\.(png|jpe?g)$/i.test(b.logo) ? b.logo : '/assets/logo-512.png';
  return /^https:\/\//.test(config.websiteUrl) ? `${config.websiteUrl}${raster}` : null;
}
async function sendImage(to, link, caption) {
  if (!configured() || !link) return { ok: false, error: 'not available' };
  try {
    const name = (await brand.get()).name;
    await graph(`/${W.phoneNumberId}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'image', image: { link, caption: brand.apply(String(caption || ''), name).slice(0, 1000) } }) });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
}
async function downloadMedia(mediaId) {
  const meta = await graph(`/${mediaId}`);
  if (!meta.url) throw new Error('Media not found');
  if (!/^https:\/\/[a-z0-9.-]*(fbcdn\.net|facebook\.com|whatsapp\.net|whatsapp\.com)\//i.test(meta.url)) throw new Error('Unexpected media address');
  const r = await fetch(meta.url, { headers: { Authorization: `Bearer ${W.token}` } });
  if (!r.ok) throw new Error('Could not download the picture');
  const buf = Buffer.from(await r.arrayBuffer());
  return { buffer: buf, mime: meta.mime_type || r.headers.get('content-type') || 'image/jpeg' };
}

// ---------- webhook security ----------
function verifySignature(raw, header) {
  if (!W.appSecret || !header || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false;
  const mac = crypto.createHmac('sha256', W.appSecret).update(raw).digest();
  return crypto.timingSafeEqual(mac, Buffer.from(header.slice(7), 'hex'));
}
function verifyChallenge(q) {
  return q['hub.mode'] === 'subscribe' && W.verifyToken && q['hub.verify_token'] === W.verifyToken ? String(q['hub.challenge'] || '') : null;
}

// ---------- account link ----------
async function makeLinkCode(userId) {
  const code = String(crypto.randomInt(0, 1e8)).padStart(8, '0');
  await db.query(`DELETE FROM whatsapp_link_codes WHERE user_id=$1 OR expires_at<now()`, [userId]);
  await db.query(`INSERT INTO whatsapp_link_codes(code,user_id,expires_at) VALUES ($1,$2,now()+interval '15 minutes')`, [code, userId]);
  return code;
}
async function linkWithCode(waId, code) {
  const row = (await db.query(`DELETE FROM whatsapp_link_codes WHERE code=$1 AND expires_at>now() RETURNING user_id`, [String(code).replace(/\D/g, '')])).rows[0];
  if (!row) return { ok: false, error: 'That code is wrong or has expired. Make a new one in Profile on the website.' };
  try { await db.query(`INSERT INTO whatsapp_links(user_id,wa_id) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET wa_id=EXCLUDED.wa_id, linked_at=now()`, [row.user_id, waId]); }
  catch (e) { if (e.code === '23505') return { ok: false, error: 'This WhatsApp number is already linked to another account.' }; throw e; }
  return { ok: true, userId: row.user_id };
}
const linkedUser = async (waId) => (await db.query(`SELECT u.id,u.full_name,u.status FROM whatsapp_links l JOIN users u ON u.id=l.user_id WHERE l.wa_id=$1`, [waId])).rows[0] || null;
const getState = async (waId) => (await db.query('SELECT state FROM whatsapp_sessions WHERE wa_id=$1 AND updated_at>now()-interval \'30 minutes\'', [waId])).rows[0]?.state || null;
const setState = (waId, st) => (st
  ? db.query(`INSERT INTO whatsapp_sessions(wa_id,state) VALUES ($1,$2) ON CONFLICT (wa_id) DO UPDATE SET state=EXCLUDED.state, updated_at=now()`, [waId, JSON.stringify(st)])
  : db.query('DELETE FROM whatsapp_sessions WHERE wa_id=$1', [waId]));

const MENU = (name) => `*${name}*\nReply with a number:\n1 💰 My balance\n2 📋 My listings\n3 💼 Create a listing\n4 🛟 Contact support\n5 🧾 Recent transactions\n6 📝 Raise a support ticket\n7 🎫 My tickets\n8 💬 Live chat with our team\n\nSend *menu* any time. Send *cancel* to stop what you are doing.`;

async function categories() { return (await db.query('SELECT category_code, category_name, base_price FROM pricing_rules WHERE active AND (active_from IS NULL OR active_from<=now()) AND (active_until IS NULL OR active_until>=now()) ORDER BY category_name')).rows; }
const sellFields = async () => (await db.query('SELECT * FROM listing_fields WHERE enabled ORDER BY sort_order')).rows;

function askField(st) {
  const f = st.fields[st.i];
  const head = `Step ${st.i + 1} of ${st.fields.length}: *${f.label}*${f.help_text ? `\n${f.help_text}` : ''}${f.required ? '' : '\n(optional - send *skip* to leave it empty)'}`;
  if (f.field_type === 'image') return `${head}\nSend ONE screenshot as a picture. Never include passwords, keys or OTPs.`;
  if (f.field_type === 'select') return `${head}\n${(f.options || []).map((o, i) => `${i + 1} - ${o}`).join('\n')}`;
  if (f.field_key === 'service_date') return `${head}\nFormat: YYYY-MM-DD`;
  return head;
}
function acceptText(st, f, text) {
  if (f.field_key === 'email') { if (!bulk.EMAIL_RE.test(text)) return 'That does not look like a valid email address.'; st.data.email = text.toLowerCase(); return null; }
  if (f.field_key === 'first_name') { if (!bulk.NAME_RE.test(text)) return 'Please send a valid first name (letters only).'; st.data.firstName = text; return null; }
  if (f.field_key === 'surname') { if (!bulk.NAME_RE.test(text)) return 'Please send a valid surname (letters only).'; st.data.surname = text; return null; }
  if (f.field_key === 'service_date') { if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) return 'Please use the format YYYY-MM-DD.'; st.data.date = text; return null; }
  if (f.field_type === 'select') { const o = (f.options || [])[Number(text) - 1]; if (!o) return 'Please reply with one of the numbers.'; st.extra[f.field_key] = o; return null; }
  if (f.field_type === 'number' && !Number.isFinite(Number(text))) return 'Please send a number.';
  st.extra[f.field_key] = text.slice(0, 1000); return null;
}

/** Handle one incoming message. Returns after replying. */
async function handleMessage(msg) {
  const waId = String(msg.from);
  const name = (await brand.get()).name;
  const text = msg.type === 'text' ? String(msg.text?.body || '').trim() : '';
  const low = text.toLowerCase();
  const reply = (t) => sendText(waId, t);

  const user = await linkedUser(waId);
  if (!user) {
    const m = /^(?:link\s+)?(\d{8})$/i.exec(text.replace(/\s+/g, ' '));
    if (m) {
      const r = await linkWithCode(waId, m[1]);
      if (!r.ok) return reply(`Error: ${r.error}`);
      await sendImage(waId, await logoUrl(), `Done. Your WhatsApp is linked to ${name}.`);
      return reply(MENU(name));
    }
    await sendImage(waId, await logoUrl(), `Welcome to ${name}.`);
    return reply(`To use ${name} here, link your account:\n1. Log in on the website\n2. Open Profile → Connect WhatsApp\n3. Send the 8-digit code to this chat.`);
  }
  if (user.status !== 'active') return reply('Your account is not active. Please contact support from the website.');

  let st = await getState(waId);
  if (low === 'cancel') { await setState(waId, null); return reply('Cancelled.'); }
  if (low === 'menu' || low === 'hi' || low === 'hello' || low === 'start' || low === 'help') { await setState(waId, null); return reply(`Hello ${user.full_name}!\n${MENU(name)}`); }

  if (st && st.flow === 'sell') return sellStep(waId, user, st, msg, text, reply);
  const support = require('./support');
  if (st && st.flow === 'chat') {
    if (low === 'exit') { await setState(waId, null); return reply('Live chat closed. Send menu for options.'); }
    if (!text) return reply('Please send text only. Send exit to leave the chat.');
    await support.chatSend(user.id, text.slice(0, 2000), 'whatsapp'); return reply('Sent to our team. Send exit to leave the chat.');
  }
  if (st && st.flow === 'ticket') {
    if (st.step === 'subject') { if (text.length < 3) return reply('Send a short subject (at least 3 characters).'); await setState(waId, { flow: 'ticket', step: 'body', subject: text.slice(0, 120) }); return reply('Now describe the problem in one message.'); }
    if (text.length < 5) return reply('Please describe the problem (at least 5 characters).');
    try { const t = await support.createTicket(user.id, { category: 'other', subject: st.subject, body: text.slice(0, 3000), source: 'whatsapp' }); await setState(waId, null); return reply(`Ticket created${t && t.ticket_code ? `: ${t.ticket_code}` : ''}. We will reply on the website and in your notifications.`); }
    catch (e) { await setState(waId, null); return reply(`Could not create the ticket: ${e.message || 'please try again later'}`); }
  }

  if (low === '1' || low === 'balance') {
    const w = (await db.query('SELECT available, hold FROM wallets WHERE user_id=$1', [user.id])).rows[0] || { available: 0, hold: 0 };
    return reply(`Available: ₹${Number(w.available).toLocaleString('en-IN')}\nOn hold: ₹${Number(w.hold).toLocaleString('en-IN')}`);
  }
  if (low === '2' || low === 'listings') {
    const rows = (await db.query('SELECT listing_code, service_name, status, price FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 8', [user.id])).rows;
    return reply(rows.length ? `Your latest listings:\n${rows.map((r) => `${r.listing_code} · ${r.service_name} · ${r.status} · ₹${Number(r.price)}`).join('\n')}` : 'You have no listings yet. Send 3 to create one.');
  }
  if (low === '3' || low === 'sell') {
    if (!(await features.isEnabled('sell'))) return reply('Creating listings is turned off right now.');
    const cats = await categories();
    if (!cats.length) return reply('No categories are open for submission right now.');
    await setState(waId, { flow: 'sell', step: 'category', cats: cats.map((c) => c.category_code), data: {}, extra: {} });
    return reply(`Choose a category:\n${cats.map((c, i) => `${i + 1} - ${c.category_name} (from ₹${Number(c.base_price)})`).join('\n')}`);
  }
  if (low === '4' || low === 'support') { const sn = await supportNumber(); return reply(`For support, open ${config.websiteUrl}/app and choose Support${sn ? `, or message our support team on WhatsApp: https://wa.me/${sn}` : ', or use our Telegram support bot'}.`); }
  if (low === '5' || low === 'transactions') {
    const rows = (await db.query('SELECT type, amount, created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 6', [user.id])).rows;
    return reply(rows.length ? `Recent transactions:\n${rows.map((r) => `${new Date(r.created_at).toISOString().slice(0, 10)} · ${r.type} · ₹${Number(r.amount).toLocaleString('en-IN')}`).join('\n')}` : 'No transactions yet.');
  }
  if (low === '6' || low === 'ticket') { await setState(waId, { flow: 'ticket', step: 'subject' }); return reply('Support ticket. Send a short subject. Send cancel to stop.'); }
  if (low === '7' || low === 'tickets') {
    const rows = (await support.listTickets(user.id)).slice(0, 6);
    return reply(rows.length ? `Your tickets:\n${rows.map((t) => `${t.ticket_code || t.id} · ${t.subject} · ${t.status}`).join('\n')}` : 'You have no tickets.');
  }
  if (low === '8' || low === 'chat') { await setState(waId, { flow: 'chat' }); return reply('Live chat is open. Write your message; our team replies on the website chat and here is not guaranteed in real time. Send exit to leave.'); }
  return reply(MENU(name));
}

async function sellStep(waId, user, st, msg, text, reply) {
  const low = text.toLowerCase();
  if (st.step === 'category') {
    const code = st.cats[Number(text) - 1];
    if (!code) return reply('Please reply with one of the category numbers.');
    st.data.category = code; st.fields = await sellFields(); st.i = 0; st.step = 'fields';
    await setState(waId, st); return reply(askField(st));
  }
  if (st.step === 'fields') {
    const f = st.fields[st.i];
    if (f.field_type === 'image') {
      if (msg.type !== 'image') return reply('Please send the screenshot as a picture.');
      try {
        const m = await downloadMedia(msg.image.id);
        listings.validateScreenshot(m.buffer, m.mime, Number(await db.getSetting('max_screenshot_mb', 5)));
        st.data.screenshot = { b64: m.buffer.toString('base64'), mime: m.mime };
      } catch (e) { return reply(`Error: ${e.message}`); }
    } else {
      if (msg.type !== 'text') return reply('Please send text for this step.');
      if (low === 'skip' && !f.required) { /* leave empty */ } else {
        const err = acceptText(st, f, text); if (err) return reply(`Error: ${err}`);
      }
    }
    st.i += 1;
    if (st.i < st.fields.length) { await setState(waId, st); return reply(askField(st)); }
    st.step = 'confirm'; await setState(waId, st);
    const q = await listings.quote(st.data.category, st.data.date || null).catch(() => null);
    return reply(`Please check:\nCategory: ${st.data.category}\nEmail: ${st.data.email || '-'}\nName: ${st.data.firstName || '-'} ${st.data.surname || ''}\nDate: ${st.data.date || '-'}${q && q.eligible ? `\nQuoted price: ₹${q.price}` : ''}\n\nReply *yes* to submit or *cancel*.`);
  }
  if (st.step === 'confirm') {
    if (low !== 'yes' && low !== 'y') return reply('Reply *yes* to submit or *cancel* to stop.');
    await setState(waId, null); // prevents a double submission on a repeated "yes"
    try {
      const shot = st.data.screenshot ? { buffer: Buffer.from(st.data.screenshot.b64, 'base64'), mime: st.data.screenshot.mime } : undefined;
      const l = await listings.createListing(user.id, { categoryCode: st.data.category, email: st.data.email, firstName: st.data.firstName, surname: st.data.surname, serviceDate: st.data.date, extra: st.extra, screenshot: shot, source: 'whatsapp' });
      return reply(`Submitted: ${l.listing_code} - pending review.`);
    } catch (e) { return reply(`Error: Could not submit: ${e.message}`); }
  }
  await setState(waId, null); return reply('Send *menu* to start again.');
}

/** Process a webhook body. Each message id is handled once; errors are logged, never thrown back to WhatsApp. */
async function handleWebhook(body) {
  if (!(await enabled())) return;
  for (const entry of body.entry || []) for (const ch of entry.changes || []) {
    const v = ch.value || {};
    for (const msg of v.messages || []) {
      try {
        const fresh = await db.query('INSERT INTO whatsapp_seen(message_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING 1', [msg.id]);
        if (!fresh.rowCount) continue;
        await handleMessage(msg);
      } catch (e) { console.error('[whatsapp] message failed:', e.message); }
    }
  }
  db.query(`DELETE FROM whatsapp_seen WHERE created_at<now()-interval '3 days'`).catch(() => {});
}

// ---------- settings for the admin page ----------
async function adminState() {
  const env = { WHATSAPP_TOKEN: Boolean(W.token), WHATSAPP_PHONE_NUMBER_ID: Boolean(W.phoneNumberId), WHATSAPP_VERIFY_TOKEN: Boolean(W.verifyToken), WHATSAPP_APP_SECRET: Boolean(W.appSecret), WHATSAPP_BUSINESS_NUMBER: Boolean(W.number) };
  return { configured: configured(), enabled: await enabled(), switch: (await db.getSetting('whatsapp_enabled', true)) !== false, env, webhook_url: `${config.websiteUrl}/webhooks/whatsapp`, linked_users: Number((await db.query('SELECT count(*) n FROM whatsapp_links')).rows[0].n) };
}
async function saveSettings(b) { await db.setSetting('whatsapp_enabled', b.switch === true || b.switch === 'true'); }
/** Public info for the website: only present when WhatsApp is really configured and switched on. */
// Two separate WhatsApp numbers: the LISTING number (this bot, where users create listings) and the SUPPORT number (human help).
// Both can be set in Admin > Live chat; the listing number falls back to WHATSAPP_BUSINESS_NUMBER.
async function listingNumber() { const v = String(await db.getSetting('whatsapp_listing_number', '') || '').replace(/[^\d]/g, ''); return v || W.number || null; }
async function supportNumber() { return String(await db.getSetting('support_whatsapp', '') || '').replace(/[^\d]/g, '') || null; }
async function publicInfo() { return (await enabled()) ? { enabled: true, number: await listingNumber(), support: await supportNumber() } : null; }

module.exports = { configured, enabled, sendText, sendImage, logoUrl, verifySignature, verifyChallenge, makeLinkCode, linkWithCode, handleWebhook, handleMessage, adminState, saveSettings, publicInfo, AppError };
