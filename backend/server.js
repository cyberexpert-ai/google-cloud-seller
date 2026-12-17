const path = require('path');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cfg = require('../config');

cfg.validate();

const { pool, query } = require('./db');
const { loadUser, csrf } = require('./middleware/auth');
const { AppError } = require('./errors');
const attachments = require('./services/attachments');
const admin = require('./services/admin');
const broadcast = require('./services/broadcast');
const notify = require('./services/notify');
const { createBot } = require('../bot');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://telegram.org'],
      frameSrc: ['https://oauth.telegram.org', 'https://www.youtube.com', 'https://player.vimeo.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
}));

let bot = null;
// Telegram webhook (only mounted in webhook mode). Verified with the secret token header.
if (cfg.botMode === 'webhook') {
  bot = createBot();
  app.use(bot.webhookCallback('/telegram/webhook', { secretToken: cfg.webhookSecret }));
}

app.use(express.json({ limit: '300kb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please slow down.' } }));
app.use('/api', loadUser, csrf);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/user'));

app.get('/health', async (req, res) => {
  try { await query('SELECT 1'); res.json({ status: 'ok', bot: cfg.botMode, time: new Date().toISOString() }); }
  catch { res.status(503).json({ status: 'db_unavailable' }); }
});

app.use(express.static(path.join(__dirname, '..', 'frontend'), { extensions: ['html'], maxAge: cfg.prod ? '1h' : 0 }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'frontend', 'index.html')));

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File is too large (max 5 MB)' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body' });
  console.error('[error]', req.method, req.originalUrl, err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

async function main() {
  if (cfg.autoMigrate) await require('../database/migrate').migrate();
  await admin.seedAdmin();
  await broadcast.markInterrupted();
  if (!bot) bot = createBot();
  notify.setTelegram(bot.telegram);
  const server = app.listen(cfg.port, () => console.log(`[server] listening on :${cfg.port} (${cfg.prod ? 'production' : 'development'}, bot mode: ${cfg.botMode})`));

  // Exactly one update mechanism is active at a time.
  if (cfg.botMode === 'webhook') {
    await bot.telegram.setWebhook(`${cfg.websiteUrl}/telegram/webhook`, { secret_token: cfg.webhookSecret, allowed_updates: ['message', 'callback_query'] });
    console.log('[bot] webhook set');
  } else {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    bot.launch({ allowedUpdates: ['message', 'callback_query'] }).catch((e) => { console.error('[bot] polling stopped', e); process.exit(1); });
    console.log('[bot] polling started');
  }

  const tick = () => attachments.cleanupExpired().catch((e) => console.error('[cleanup]', e.message));
  tick();
  const timer = setInterval(tick, 60 * 60 * 1000);

  const stop = async (sig) => {
    console.log(`[server] ${sig} received, shutting down`);
    clearInterval(timer);
    if (cfg.botMode === 'polling') bot.stop(sig);
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
}

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
if (require.main === module) main().catch((e) => { console.error('[fatal]', e); process.exit(1); });
module.exports = { app, main };
