const { query } = require('../db');
const cfg = require('../../config');
const { AppError } = require('../errors');

const DEFAULTS = {
  max_listing_age_days: 3,
  max_bulk_rows: 50,
  max_daily_listings_per_user: 100,
  min_withdrawal: 100,
  max_withdrawal: 50000,
  withdrawal_fee_flat: 0,
  withdrawal_fee_percent: 0,
  withdrawal_processing_time: '24-48 hours',
  referral_reward: 0,
  referral_required_listings: 1,
  referral_require_approved: true,
  referral_eligibility_days: 30,
  referral_campaign_start: null,
  referral_campaign_end: null,
  referral_max_rewards_per_user: 0,
  referral_auto_credit: true,
  channels_enforced: true,
  maintenance_mode: false,
  registration_open: true,
  submissions_open: true,
  notifications_enabled: true,
  website_url: cfg.websiteUrl || '',
  bot_username: cfg.botUsername,
  support_username: cfg.supportUsername,
};
const NULLABLE_DATES = ['referral_campaign_start', 'referral_campaign_end'];

let cache = null;
let at = 0;

async function load() {
  if (cache && Date.now() - at < 5000) return cache;
  const { rows } = await query('SELECT key, value FROM system_settings');
  const m = { ...DEFAULTS };
  rows.forEach((r) => { if (r.key in DEFAULTS) m[r.key] = r.value; });
  cache = m;
  at = Date.now();
  return m;
}
const getAll = async () => ({ ...(await load()) });
const get = async (k) => (await load())[k];

function coerce(key, raw) {
  const def = DEFAULTS[key];
  if (NULLABLE_DATES.includes(key)) {
    if (raw === null || raw === '' || raw === 'null') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) throw new AppError(`${key} must be YYYY-MM-DD or null`);
    return String(raw);
  }
  if (typeof def === 'boolean') {
    if (raw === true || raw === 'true') return true;
    if (raw === false || raw === 'false') return false;
    throw new AppError(`${key} must be true or false`);
  }
  if (typeof def === 'number') {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) throw new AppError(`${key} must be a number >= 0`);
    return n;
  }
  const s = String(raw).trim();
  if (!s && key !== 'website_url') throw new AppError(`${key} cannot be empty`);
  if (key.endsWith('_username')) return s.replace(/^@/, '');
  if (key === 'website_url') return s.replace(/\/$/, '');
  return s;
}

async function set(key, raw) {
  if (!(key in DEFAULTS)) throw new AppError('Unknown setting: ' + key);
  const value = coerce(key, raw);
  await query(
    `INSERT INTO system_settings(key, value) VALUES($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, JSON.stringify(value)]
  );
  cache = null;
  return value;
}

module.exports = { DEFAULTS, getAll, get, set, invalidate: () => { cache = null; } };
