const { Pool } = require('pg');
const cfg = require('../config');

const pool = new Pool({
  connectionString: cfg.databaseUrl,
  ssl: cfg.dbSsl ? { rejectUnauthorized: false } : false,
  max: 10,
});
pool.on('error', (e) => console.error('[pg] pool error:', e.message));

async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

module.exports = { pool, query: (t, p) => pool.query(t, p), tx };
