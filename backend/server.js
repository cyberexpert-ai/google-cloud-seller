'use strict';
const http = require('http');
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('../config');
const db = require('./db');
const realtime = require('./services/realtime');
const { sha256 } = require('./services/crypto');
const { helmetMw, apiLimiter, csrf, dedupe, errorHandler } = require('./middleware/security');
const { loadSession } = require('./middleware/auth');
const jobs = require('./jobs/runner');

function buildApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmetMw);
  app.use((req, res, next) => { if (require('./services/seo').NOINDEX.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow'); next(); }); // private areas stay out of search results
  app.use('/webhooks/whatsapp', require('./routes/whatsappHook')); // raw body needed for the signature check
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try { await db.query('SELECT 1'); res.json({ status: 'ok' }); } catch { res.status(503).json({ status: 'db_down' }); }
  });

  app.use('/api', apiLimiter, loadSession, csrf, dedupe, async (req, res, next) => {
    if (req.path.startsWith('/admin') || req.path.startsWith('/telegram') || req.path.startsWith('/public')) return next();
    if (await db.getSetting('maintenance_mode', false) === true) return res.status(503).json({ error: 'Maintenance in progress' });
    next();
  });
  app.use('/api/public', require('./routes/public'));
  app.use('/api/auth', require('./routes/auth2'));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/admin', require('./routes/admin8'));
  app.use('/api/admin', require('./routes/admin7'));
  app.use('/api/admin', require('./routes/admin6'));
  app.use('/api/admin', require('./routes/admin5'));
  app.use('/api/admin', require('./routes/admin4'));
  app.use('/api/admin', require('./routes/admin3'));
  app.use('/api/admin', require('./routes/admin2')); // before admin.js: overrides banners, paid-with-proof
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api/telegram', require('./routes/telegram'));
  app.use('/api', require('./routes/public6'));
  app.use('/api', require('./routes/user7'));
  app.use('/api', require('./routes/user5'));
  app.use('/api', require('./routes/user4'));
  app.use('/api', require('./routes/user3'));
  app.use('/api', require('./routes/user2')); // before user.js: overrides sell, withdrawals
  app.use('/api', require('./routes/user'));

  app.use(require('./routes/seoRoutes')); // 2.2: noindex headers, redirects, robots.txt, sitemap.xml (before every page route)
  app.use(require('./routes/pages3')); // 2.2: company, leadership, team portfolio, blog
  app.use(require('./routes/pages2')); // 1.9 pages (team, help center, gift card brands) win over the generic /:name resolver
  app.use(require('./routes/pages')); // landing (/), app shell (/app), legal pages (/legal/*)
  app.use('/media', express.static(require('./services/media').mediaDir(), { index: false, dotfiles: 'deny', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }));
  app.use('/gift-card-images', express.static(path.join(__dirname, '..', 'gift-card-images'), { index: false, dotfiles: 'deny', maxAge: '1h' })); // repo-root folder: gift-card-images/ajio/AJIO-500.png
  app.get('/gift-card-images/:file', require('./routes/giftImages')); // 2.5: wrong extension or missing picture -> found file or a generated card, never a broken image
  app.use(express.static(path.join(__dirname, '..', 'frontend', 'public')));
  app.use('/superadmin', express.static(path.join(__dirname, '..', 'frontend', 'admin')));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(require('./routes/seoRoutes').notFound);
  app.use(errorHandler);
  return app;
}

async function main() {
  if (config.isProd && config.sessionSecret === 'dev-only-change-me') throw new Error('Set SESSION_SECRET in production');
  const app = buildApp();
  const server = http.createServer(app);
  const io = realtime.init(server);
  io.use(async (socket, next) => { // authenticate sockets with the same session cookie
    try {
      const m = /finzo_sid=([a-f0-9]+)/.exec(socket.handshake.headers.cookie || '');
      if (!m) return next(new Error('unauthorized'));
      const s = (await db.query('SELECT user_id, admin_id FROM user_sessions WHERE token_hash=$1 AND expires_at>now()', [sha256(m[1])])).rows[0];
      if (!s) return next(new Error('unauthorized'));
      socket.data = s; next();
    } catch (e) { next(e); }
  });
  io.on('connection', (socket) => {
    if (socket.data.user_id) socket.join(`user:${socket.data.user_id}`);
    if (socket.data.admin_id) socket.join('admins');
  });

  await require('./services/filestore').restoreMissing().then((n) => n && console.log(`restored ${n} uploaded file(s) from the database`)).catch((e) => console.error('file restore failed:', e.message));
  await require('./services/seoTemplates').ensureBuiltins().catch((e) => console.error('seo templates seed failed:', e.message));
  await require('./services/giftStore').bootSync().catch((e) => console.error('gift store sync failed:', e.message));
  await require('./services/team').cleanDemoText().catch((e) => console.error('team text cleanup failed:', e.message));
  await require('./services/blog').seedPosts().catch((e) => console.error('blog seed failed:', e.message));
  await require('./services/company').ensure().catch((e) => console.error('company pages seed failed:', e.message));
  await require('./services/company').cleanDemoText().catch((e) => console.error('company text cleanup failed:', e.message));
  await require('./services/team').seed().catch((e) => console.error('team seed failed:', e.message));
  await require('./services/team').seedProfiles().catch((e) => console.error('team profiles seed failed:', e.message));
  await require('./services/legalPages').ensureLegalPages().catch((e) => console.error('legal pages seed failed:', e.message));
  const stopJobs = process.env.RUN_JOBS_IN_WEB === 'false' ? () => {} : jobs.start();
  const bots = [];
  if (config.runBotsInWeb) {
    for (const name of ['seller', 'support']) {
      try { bots.push(require(`../bot/${name}`).start(app)); } catch (e) { console.error(`[${name}] failed to start:`, e.message); }
    }
  }
  setInterval(() => { require('./services/giftWithdrawals').pollAllPending().catch((e) => console.error('provider poll failed:', e.message)); }, 120000).unref();
  server.listen(config.port, () => console.log(`ZOVO Seller listening on ${config.port}`));

  const shutdown = async (sig) => {
    console.log(`${sig} received, shutting down`);
    stopJobs();
    await Promise.all(bots.map((b) => b && b.stop && b.stop(sig).catch(() => {})));
    server.close(async () => { await db.pool.end(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { buildApp };
