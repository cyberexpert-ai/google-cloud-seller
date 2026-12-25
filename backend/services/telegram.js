'use strict';
// Thin Telegram Bot API client (no polling here) so the backend can push to either bot.
const config = require('../../config');

async function api(token, method, body) {
  if (!token) throw new Error('bot token not configured');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) {
    const err = new Error(json.description || `telegram_http_${res.status}`);
    err.code = json.error_code; throw err;
  }
  return json.result;
}

const tokenFor = (bot) => (bot === 'support' ? config.bots.supportToken : config.bots.sellerToken);

async function sendMessage(bot, chatId, text, extra = {}) {
  return api(tokenFor(bot), 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
}

// Returns {member:boolean, error?:string}; handles Telegram API failures explicitly.
async function isMember(chatId, telegramId) {
  try {
    const r = await api(config.bots.sellerToken, 'getChatMember', { chat_id: chatId, user_id: telegramId });
    return { member: ['creator', 'administrator', 'member', 'restricted'].includes(r.status) && r.status !== 'left' };
  } catch (e) {
    return { member: false, error: e.message };
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

module.exports = { api, sendMessage, isMember, esc };
