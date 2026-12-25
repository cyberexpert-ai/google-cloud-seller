'use strict';
// Usage: ADMIN_EMAIL=you@x.com ADMIN_PASSWORD='long-password' node scripts/create-super-admin.js
require('dotenv').config();
const argon2 = require('argon2');
const { Pool } = require('pg');

(async () => {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 12) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 12 chars)'); process.exit(1); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false });
  const role = await pool.query("SELECT id FROM admin_roles WHERE name='super_admin'");
  if (!role.rowCount) { console.error('Run migrations with --seed first'); process.exit(1); }
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  await pool.query(
    `INSERT INTO admin_users(email,name,password_hash,role_id,telegram_id) VALUES ($1,'Super Admin',$2,$3,$4)
     ON CONFLICT (email) DO UPDATE SET password_hash=EXCLUDED.password_hash`,
    [email, hash, role.rows[0].id, process.env.ADMIN_TELEGRAM_ID || null]);
  console.log('Super admin ready:', email);
  await pool.end();
})();
