'use strict';
const { Pool } = require('pg');
const config = require('../config');

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
  max: 10,
});

const query = (text, params) => pool.query(text, params);

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
}

async function getSetting(key, fallback = null, q = pool) {
  const r = await q.query('SELECT value FROM system_settings WHERE key=$1', [key]);
  return r.rowCount ? r.rows[0].value : fallback;
}
async function setSetting(key, value) {
  await pool.query(
    `INSERT INTO system_settings(key,value) VALUES ($1,$2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [key, JSON.stringify(value)]);
}

module.exports = { pool, query, tx, getSetting, setSetting };
