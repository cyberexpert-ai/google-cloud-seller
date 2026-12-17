const auth = require('../services/auth');
const admin = require('../services/admin');
const channels = require('../services/channels');
const settings = require('../services/settings');
const { AppError } = require('../errors');

const COOKIE = 'gcs_sid';
function parseCookies(h = '') {
  const out = {};
  h.split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const loadUser = wrap(async (req, res, next) => {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  req.sid = sid;
  req.user = sid ? await auth.sessionUser(sid) : null;
  next();
});

// CSRF: cookies are SameSite=Lax, and every state-changing request must carry a custom header
// (browsers cannot add it cross-site without a CORS preflight, which we never allow) and a same-origin Origin.
function csrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'gcs') return res.status(403).json({ error: 'CSRF check failed' });
  const o = req.get('origin');
  if (o) { try { if (new URL(o).host !== req.get('host')) return res.status(403).json({ error: 'CSRF check failed' }); } catch { return res.status(403).json({ error: 'CSRF check failed' }); } }
  next();
}

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in', code: 'AUTH' });
  if (req.user.status === 'banned') return res.status(403).json({ error: 'Your account has been banned', code: 'BANNED' });
  if (req.user.status === 'suspended' && req.method !== 'GET') return res.status(403).json({ error: 'Your account is suspended. Contact support.', code: 'SUSPENDED' });
  next();
}

const requireAdmin = wrap(async (req, res, next) => {
  if (!req.user || !(await admin.isAdmin(req.user.telegram_id))) return res.status(403).json({ error: 'Forbidden' });
  req.adminTg = req.user.telegram_id;
  next();
});

// Server-side maintenance + channel gate for protected features.
const protectedGate = wrap(async (req, res, next) => {
  const isAdm = await admin.isAdmin(req.user.telegram_id);
  if (!isAdm && (await settings.get('maintenance_mode'))) return res.status(503).json({ error: 'The platform is under maintenance. Please try again later.', code: 'MAINTENANCE' });
  if (!isAdm) {
    const s = await channels.check(req.user);
    if (!s.ok) return res.status(403).json({ error: 'Join the required channels to continue', code: 'CHANNELS' });
  }
  next();
});

module.exports = { COOKIE, wrap, loadUser, csrf, requireUser, requireAdmin, protectedGate, parseCookies };
