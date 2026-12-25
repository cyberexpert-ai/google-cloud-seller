'use strict';
// lazy so permission middleware can be unit-tested without a database driver
const db = { query: (...args) => require('../db').query(...args) };
const { sha256 } = require('../services/crypto');

const ROLE_PERMS_CACHE = new Map();
const lastSeenWrite = new Map(); // adminId -> ms; throttles presence updates to once a minute

async function loadSession(req, _res, next) {
  try {
    const token = req.cookies && req.cookies.finzo_sid;
    if (token) {
      const s = (await db.query(`SELECT s.*, u.status, u.full_name, u.email, u.email_verified FROM user_sessions s LEFT JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`, [sha256(token)])).rows[0];
      if (s) {
        req.session = s;
        if (s.user_id && s.status === 'active') req.user = { id: s.user_id, full_name: s.full_name, email: s.email, email_verified: s.email_verified };
        if (s.admin_id) {
          const a = (await db.query(`SELECT a.id,a.name,a.email,r.name role, a.active FROM admin_users a JOIN admin_roles r ON r.id=a.role_id WHERE a.id=$1`, [s.admin_id])).rows[0];
          if (a && a.active) {
            if (!ROLE_PERMS_CACHE.has(a.role)) {
              ROLE_PERMS_CACHE.set(a.role, (await db.query(`SELECT permission FROM admin_permissions p JOIN admin_roles r ON r.id=p.role_id WHERE r.name=$1`, [a.role])).rows.map((x) => x.permission));
            }
            req.admin = { ...a, permissions: ROLE_PERMS_CACHE.get(a.role) };
            if (Date.now() - (lastSeenWrite.get(a.id) || 0) > 60000) { lastSeenWrite.set(a.id, Date.now()); db.query('UPDATE admin_users SET last_seen_at=now() WHERE id=$1', [a.id]).catch(() => {}); }
          }
        }
      }
    }
    next();
  } catch (e) { next(e); }
}

const requireUser = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Login required' }));
const requireAdmin = (perm) => (req, res, next) => {
  if (!req.admin) return res.status(401).json({ error: 'Admin login required' });
  const p = req.admin.permissions;
  if (perm && !p.includes('*') && !p.includes(perm)) return res.status(403).json({ error: 'Forbidden' });
  next();
};

async function audit(req, action, targetType, targetId, details) {
  await db.query('INSERT INTO admin_audit_logs(admin_id,action,target_type,target_id,details,ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [req.admin && req.admin.id, action, targetType, targetId ? String(targetId) : null, details ? JSON.stringify(details) : null, req.ip]);
}

module.exports = { loadSession, requireUser, requireAdmin, audit };
