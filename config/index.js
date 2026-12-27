'use strict';
try { require('dotenv').config(); } catch { /* dotenv optional: platform env vars are used in production */ }

const env = process.env;
module.exports = {
  nodeEnv: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  port: parseInt(env.PORT || '3000', 10),
  databaseUrl: env.DATABASE_URL,
  databaseSsl: env.DATABASE_SSL !== 'false' && env.NODE_ENV === 'production',
  websiteUrl: (env.WEBSITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  apiBaseUrl: env.API_BASE_URL || '',
  sessionSecret: env.SESSION_SECRET || 'dev-only-change-me',
  dataEncryptionKey: env.DATA_ENCRYPTION_KEY || '', // 64 hex chars (32 bytes)
  bots: {
    sellerToken: env.BOT_TOKEN || env.SELLER_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || '',
    supportToken: env.SUPPORT_BOT_TOKEN || env.TELEGRAM_SUPPORT_BOT_TOKEN || '',
    mode: env.BOT_MODE || 'polling', // polling | webhook (never both)
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
    sellerUsername: (env.TELEGRAM_SELLER_USERNAME || env.SELLER_BOT_USERNAME || '').replace(/^@/, ''),
    supportUsername: (env.TELEGRAM_SUPPORT_USERNAME || env.SUPPORT_BOT_USERNAME || '').replace(/^@/, ''),
  },
  notifier: { // separate send-only bot (e.g. @JoinAlertRobot) for channel announcements
    token: env.NOTIFIER_BOT_TOKEN || '',
    username: env.NOTIFIER_BOT_USERNAME || '',
    withdrawalChannel: env.WITHDRAWAL_CHANNEL_ID || '',
    signupChannel: env.SIGNUP_CHANNEL_ID || '',
  },
  superAdminTelegramId: env.ADMIN_TELEGRAM_ID || '',
  email: {
    host: env.EMAIL_HOST, port: parseInt(env.EMAIL_PORT || '587', 10),
    user: env.EMAIL_USER, pass: env.EMAIL_PASSWORD, from: env.EMAIL_FROM || 'ZOVO Seller <no-reply@localhost>',
  },
  whatsapp: { // optional: the feature stays hidden everywhere unless token + phone number id + verify token are all set
    token: env.WHATSAPP_TOKEN || '',
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
    verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
    appSecret: env.WHATSAPP_APP_SECRET || '',
    number: (env.WHATSAPP_BUSINESS_NUMBER || '').replace(/\D/g, ''), // shown to users as a wa.me link
    graphVersion: env.WHATSAPP_GRAPH_VERSION || 'v21.0',
  },
  gemini: { key: env.GEMINI_API_KEY || '', model: env.GEMINI_MODEL || 'gemini-2.5-flash' },
  storageDir: env.STORAGE_DIR || require('path').join(__dirname, '..', 'storage'),
  runBotsInWeb: env.RUN_BOTS_IN_WEB !== 'false',
};
