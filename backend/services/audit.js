const { pool } = require('../db');

// c = optional transaction client so the audit row commits atomically with the action.
async function log(c, { adminTg, action, targetType = null, targetId = null, details = {} }) {
  await (c || pool).query(
    'INSERT INTO admin_audit_logs(admin_telegram_id, action, target_type, target_id, details) VALUES($1,$2,$3,$4,$5)',
    [String(adminTg), action, targetType, targetId ? String(targetId) : null, JSON.stringify(details)]
  );
}
module.exports = { log };
