'use strict';
// Applies database/migrations/*.sql once each, verifies the core tables really exist,
// and falls back to database/schema.sql if they do not. Optional --seed loads sample categories/settings.
try { require('dotenv').config(); } catch { /* platform env vars are used in production */ }
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const root = path.join(__dirname, '..');
const migDir = path.join(root, 'database', 'migrations');
const schemaFile = path.join(root, 'database', 'schema.sql');

async function applySql(pool, file, name) {
  const sql = fs.readFileSync(file, 'utf8');
  if (!sql.trim()) throw new Error(`${file} is empty`);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations(name) VALUES ($1) ON CONFLICT DO NOTHING', [name]);
    await client.query('COMMIT');
    console.log(`applied ${name} (${sql.length} bytes)`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}

async function hasCoreTables(pool) {
  const r = await pool.query("SELECT to_regclass('public.users') AS u, to_regclass('public.admin_roles') AS a, to_regclass('public.listings') AS l");
  return Boolean(r.rows[0].u && r.rows[0].a && r.rows[0].l);
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const ssl = process.env.DATABASE_SSL === 'false' ? false : (process.env.NODE_ENV === 'production' || process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl });
  try {
    const h = new URL(process.env.DATABASE_URL).host;
    const t = await pool.query("SELECT string_agg(table_name, ', ' ORDER BY table_name) AS t FROM information_schema.tables WHERE table_schema='public'");
    console.log('database host:', h);
    console.log('tables already in public schema:', (t.rows[0] && t.rows[0].t) || '(none)');
    const c = await pool.query("SELECT string_agg(column_name, ', ') AS c FROM information_schema.columns WHERE table_schema='public' AND table_name='users'");
    if (c.rows[0] && c.rows[0].c) console.log('existing users table columns:', c.rows[0].c);
  } catch (e) { console.log('diagnostic skipped:', e.message); }
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');

  const files = fs.existsSync(migDir) ? fs.readdirSync(migDir).filter((f) => /^\d{3}_.+\.sql$/.test(f) && !/seed/i.test(f)).sort() : []; // stray *_seed.sql files are ignored: seeding is done by database/seeds/seed.sql
  console.log('migration files found:', files.length ? files.join(', ') : '(none)');
  for (const f of files) {
    if ((await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [f])).rowCount) continue;
    await applySql(pool, path.join(migDir, f), f);
  }

  if (!(await hasCoreTables(pool))) {
    console.warn('Core tables are missing. Re-applying the schema from scratch (all statements are idempotent).');
    await pool.query('DELETE FROM schema_migrations');
    if (files.length) for (const f of files) await applySql(pool, path.join(migDir, f), f);
    else if (fs.existsSync(schemaFile)) await applySql(pool, schemaFile, 'schema.sql');
    else throw new Error('No migration files and no database/schema.sql found. Make sure the database/ folder is committed to your repository.');
  }
  if (!(await hasCoreTables(pool))) throw new Error('Database schema could not be created. Check that database/migrations/001_init.sql is in your repository and not empty.');
  console.log('database schema OK');

  if (process.argv.includes('--seed')) {
    await pool.query(fs.readFileSync(path.join(root, 'database', 'seeds', 'seed.sql'), 'utf8'));
    console.log('seed applied');
  }
  await pool.end();
}
main().catch((e) => {
  console.error('MIGRATION FAILED:', e.message);
  if (e.position) console.error('error position in SQL file:', e.position);
  if (e.where) console.error('where:', e.where);
  if (e.hint) console.error('hint:', e.hint);
  process.exit(1);
});
