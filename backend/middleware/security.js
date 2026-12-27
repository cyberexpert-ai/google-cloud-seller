'use strict';
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { sha256 } = require('../services/crypto');

const helmetMw = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'script-src': ["'self'", 'https://telegram.org', 'https://www.gstatic.com', 'https://apis.google.com', 'https://www.google.com', 'https://www.recaptcha.net'],
      'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
      'media-src': ["'self'", 'blob:', 'data:'],
      'frame-src': ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com', 'https://www.google.com', 'https://www.recaptcha.net'],
      'connect-src': ["'self'", 'ws:', 'wss:', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://www.googleapis.com', 'https://firebaseinstallations.googleapis.com', 'https://www.google.com', 'https://www.recaptcha.net'],
      'frame-ancestors': ["'self'", 'https://web.telegram.org', 'https://*.telegram.org'],
    },
  },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // required for the Google sign-in popup
  frameguard: false, // Mini App must be framable by Telegram; CSP frame-ancestors above governs
});

const apiLimiter = rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try later' } });

// CSRF: state-changing requests with a cookie session must echo the session's csrf token in X-CSRF-Token.
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Entry points that establish a new session never act on an existing one, so a stale cookie must not block them.
  if (/^\/(auth\/(login|register|firebase|forgot|reset|telegram)|admin\/login)\/?$/.test(req.path)) return next();
  if (!req.session) return next(); // unauthenticated endpoints (login/register) are protected by SameSite + rate limits
  if (req.headers['x-csrf-token'] && req.headers['x-csrf-token'] === req.session.csrf_token) return next();
  return res.status(403).json({ error: 'CSRF check failed' });
}

// Duplicate request prevention for double-clicks: same session+route+body within 3s is rejected.
const recent = new Map();
function dedupe(req, res, next) {
  if (req.method !== 'POST' || req.is('multipart/form-data')) return next();
  const k = sha256(`${req.session ? req.session.id : req.ip}|${req.originalUrl}|${JSON.stringify(req.body || {})}`);
  const now = Date.now();
  if (recent.has(k) && now - recent.get(k) < 3000) return res.status(429).json({ error: 'Duplicate request ignored' });
  recent.set(k, now);
  if (recent.size > 5000) for (const [kk, t] of recent) if (now - t > 3000) recent.delete(kk);
  next();
}

function errorHandler(err, req, res, _next) {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Internal error' : err.message, ...(err.apiCode ? { code: err.apiCode } : {}) });
}

module.exports = { helmetMw, apiLimiter, authLimiter, csrf, dedupe, errorHandler };
