require('dotenv').config();
const path = require('path');
const e = process.env;
const prod = e.NODE_ENV === 'production';

const cfg = {
  prod,
  port: Number(e.PORT) || 3000,
  botToken: e.BOT_TOKEN || '',
  adminChatId: String(e.ADMIN_CHAT_ID || '').trim(),
  databaseUrl: e.DATABASE_URL || '',
  dbSsl: e.DATABASE_SSL ? e.DATABASE_SSL === 'true' : prod,
  supportUsername: (e.TELEGRAM_SUPPORT_USERNAME || 'GoogleCloudSellerSupportRobot').replace(/^@/, ''),
  botUsername: (e.BOT_USERNAME || 'GoogleCloudSellRobot').replace(/^@/, ''),
  websiteUrl: (e.WEBSITE_URL || '').replace(/\/$/, ''),
  sessionSecret: e.SESSION_SECRET || '',
  encryptionKey: e.ENCRYPTION_KEY || e.SESSION_SECRET || '',
  botMode: e.BOT_MODE || (prod && e.WEBSITE_URL ? 'webhook' : 'polling'),
  webhookSecret: e.WEBHOOK_SECRET || '',
  uploadDir: path.resolve(e.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
  smsApiKey: e.SMS_API_KEY || '',
  autoMigrate: e.AUTO_MIGRATE !== 'false',
};

cfg.validate = function validate() {
  const missing = ['BOT_TOKEN', 'DATABASE_URL', 'SESSION_SECRET', 'ADMIN_CHAT_ID'].filter((k) => !e[k]);
  if (missing.length) throw new Error('Missing required environment variables: ' + missing.join(', '));
  if (prod && e.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters in production');
  if (cfg.botMode === 'webhook' && !cfg.websiteUrl) throw new Error('WEBSITE_URL is required for webhook mode');
  if (cfg.botMode === 'webhook' && !cfg.webhookSecret) throw new Error('WEBHOOK_SECRET is required for webhook mode');
};

module.exports = cfg;
