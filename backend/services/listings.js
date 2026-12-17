const crypto = require('crypto');
const { parse } = require('csv-parse/sync');
const { query, tx } = require('../db');
const { AppError } = require('../errors');
const settings = require('./settings');
const pricing = require('./pricing');
const wallet = require('./wallet');
const notify = require('./notify');
const referrals = require('./referrals');
const audit = require('./audit');
const users = require('./users');
const { LISTING } = require('./labels');
const { money, r2 } = require('./util');
const v = require('../validators');

const GROUPS = { pending: ['pending_review', 'under_review'], approved: ['approved'], rejected: ['rejected'], paid: ['paid'] };

async function clean(raw) {
  const st = await settings.getAll();
  const o = {
    project_name: v.text(raw.project_name), category: v.text(raw.category),
    description: v.text(raw.description), details: v.text(raw.details || ''),
  };
  if (o.project_name.length < 3 || o.project_name.length > 120) throw new AppError('Project name must be 3-120 characters');
  if (o.description.length < 10 || o.description.length > 1000) throw new AppError('Description must be 10-1000 characters');
  if (o.details.length > 2000) throw new AppError('Service details are too long (max 2000 characters)');
  if (v.containsSecret(o.project_name, o.description, o.details)) {
    throw new AppError('Please remove any passwords, OTP/2FA codes, recovery codes, API keys or private keys. We never ask for these.', 400, 'SECRET');
  }
  const cats = await pricing.categories();
  const cat = cats.find((c) => c.toLowerCase() === o.category.toLowerCase());
  if (!cat) throw new AppError('Unknown service type. Choose one of: ' + cats.join(', '));
  o.category = cat;
  const d = v.parseDate(raw.creation_date);
  if (!d) throw new AppError('Creation date must be a valid date like 2026-01-31');
  const age = v.ageInDays(d);
  if (age < 0) throw new AppError('Creation date cannot be in the future');
  const max = Number(st.max_listing_age_days);
  if (age > max) throw new AppError(`Services older than ${max} day(s) are not eligible. Yours is ${age} day(s) old.`, 422, 'INELIGIBLE');
  o.creation_date = d.toISOString().slice(0, 10);
  o.age_days = age;
  return o;
}

async function quote(input) {
  const c = await clean({ description: 'quote only placeholder', project_name: 'quote', details: '', ...input });
  return { age_days: c.age_days, category: c.category, ...(await pricing.calculate(c.category, c.age_days)) };
}

async function create({ userId, source, type = 'single', input, attachmentId = null, batchId = null, silent = false }) {
  const st = await settings.getAll();
  if (!st.submissions_open) throw new AppError('Submissions are temporarily closed. Please try again later.', 503, 'CLOSED');
  const { rows: [u] } = await query('SELECT status FROM users WHERE id=$1', [userId]);
  if (!u || u.status !== 'active') throw new AppError('Your account cannot submit listings', 403);
  const { rows: [{ n }] } = await query("SELECT count(*)::int AS n FROM listings WHERE user_id=$1 AND created_at > now() - interval '1 day'", [userId]);
  if (n >= Number(st.max_daily_listings_per_user)) throw new AppError('Daily submission limit reached. Try again tomorrow.', 429, 'LIMIT');
  if (type === 'single' && !attachmentId) throw new AppError('A screenshot is required for single listings');
  const c = await clean(input);
  const price = await pricing.calculate(c.category, c.age_days);
  const dedupe = crypto.createHash('sha256').update([c.project_name.toLowerCase(), c.category.toLowerCase(), c.creation_date].join('|')).digest('hex');
  let listing;
  try {
    listing = await tx(async (cl) => {
      if (attachmentId) {
        const r = await cl.query('UPDATE listing_attachments SET is_temporary=false, expires_at=NULL WHERE id=$1 AND user_id=$2 AND listing_id IS NULL RETURNING id', [attachmentId, userId]);
        if (!r.rowCount) throw new AppError('Screenshot not found or already used. Please upload it again.');
      }
      const { rows: [l] } = await cl.query(
        `INSERT INTO listings(user_id, listing_type, source, project_name, category, description, details, creation_date, age_days, price_quote, dedupe_key, bulk_batch_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [userId, type, source, c.project_name, c.category, c.description, c.details, c.creation_date, c.age_days, price.amount, dedupe, batchId]);
      if (attachmentId) await cl.query('UPDATE listing_attachments SET listing_id=$1 WHERE id=$2', [l.id, attachmentId]);
      await cl.query("INSERT INTO listing_status_history(listing_id, to_status, changed_by, reason) VALUES($1,'pending_review',$2,'Submitted')", [l.id, 'user:' + source]);
      return l;
    });
  } catch (e) {
    if (e.code === '23505') throw new AppError('This listing has already been submitted', 409, 'DUPLICATE');
    throw e;
  }
  users.logActivity(userId, 'listing_submitted', { code: listing.listing_code, source });
  if (!silent) {
    await notify.toUser(userId, { type: 'listing_submitted', title: 'Your listing was submitted', lines: [`Listing ID: ${listing.listing_code}`, `Status: ${LISTING.pending_review}`, 'We will notify you about every update.'] });
    await notify.admin('New listing submitted', [`${listing.listing_code} - ${listing.project_name}`, `Type: ${listing.category} (${source})`]);
  }
  return listing;
}

function parseBulk(text, maxRows) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  if (!src.trim()) throw new AppError('No data found');
  if (src.length > 200000) throw new AppError('Bulk data is too large');
  let rows;
  try {
    rows = parse(src, { relax_column_count: true, skip_empty_lines: true, trim: true, relax_quotes: true });
  } catch (e) { throw new AppError('Could not read the data. Use: Project Name, Service Type, Creation Date, Description'); }
  if (rows.length && /project/i.test(rows[0][0] || '') && /service|type|category/i.test(rows[0][1] || '')) rows.shift();
  if (!rows.length) throw new AppError('No rows found');
  if (rows.length > maxRows) throw new AppError(`Too many rows (${rows.length}). The maximum per upload is ${maxRows}.`);
  return rows.map((r, i) => ({ line: i + 1, project_name: r[0], category: r[1], creation_date: r[2], description: r.slice(3).join(', ') }));
}

async function createBulk({ userId, source, text }) {
  const maxRows = Number((await settings.getAll()).max_bulk_rows);
  const rows = parseBulk(text, maxRows);
  const batchId = crypto.randomUUID();
  const out = { total: rows.length, valid: 0, invalid: 0, duplicates: 0, created: [], errors: [] };
  for (const r of rows) {
    try {
      const l = await create({ userId, source, type: 'bulk', input: r, batchId, silent: true });
      out.valid++;
      out.created.push(l.listing_code);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      if (e.code === 'DUPLICATE') out.duplicates++;
      else out.invalid++;
      out.errors.push({ line: r.line, project_name: r.project_name || '', reason: e.message });
      if (['CLOSED', 'LIMIT'].includes(e.code) || e.status === 403) { out.errors.push({ line: r.line + 1, reason: 'Stopped: ' + e.message }); break; }
    }
  }
  if (out.valid) {
    await notify.toUser(userId, { type: 'bulk_submitted', title: 'Your bulk submission was received', lines: [`Submitted: ${out.total}`, `Accepted: ${out.valid}`, `Invalid: ${out.invalid}`, `Duplicates: ${out.duplicates}`, `Listing IDs: ${out.created.slice(0, 20).join(', ')}${out.created.length > 20 ? ' ...' : ''}`] });
    await notify.admin('New bulk submission', [`${out.valid} listing(s) accepted via ${source}`]);
  }
  return out;
}

const present = (l, extra = {}) => ({
  id: l.id, code: l.listing_code, project_name: l.project_name, category: l.category, description: l.description,
  details: l.details, creation_date: l.creation_date, age_days: l.age_days, type: l.listing_type, source: l.source,
  status: l.status, status_label: LISTING[l.status], decision: l.admin_decision, rejection_reason: l.rejection_reason,
  info_request: l.status === 'under_review' ? l.admin_note : null,
  expected_amount: Number(l.price_quote), payment_amount: l.payment_amount == null ? null : Number(l.payment_amount),
  paid_at: l.paid_at, created_at: l.created_at, ...extra,
});

async function search({ userId, status = 'all', q = '', type, source, page = 1, pageSize = 10, exactStatus }) {
  const where = [];
  const p = [];
  const add = (sql, val) => { p.push(val); where.push(sql.replace('?', '$' + p.length)); };
  if (userId) add('l.user_id = ?', userId);
  if (exactStatus) add('l.status = ?', exactStatus);
  else if (GROUPS[status]) add('l.status = ANY(?)', GROUPS[status]);
  if (type) add('l.listing_type = ?', type);
  if (source) add('l.source = ?', source);
  if (q) {
    p.push('%' + String(q).replace(/[%_\\]/g, '\\$&') + '%');
    where.push(`(l.project_name ILIKE $${p.length} OR l.listing_code ILIKE $${p.length})`);
  }
  const w = where.join(' AND ') || 'true';
  const base = `FROM listings l JOIN users u ON u.id = l.user_id WHERE ${w}`;
  const { rows: [{ n }] } = await query(`SELECT count(*)::int AS n ${base}`, p);
  const { rows } = await query(`SELECT l.*, u.telegram_id, u.username ${base} ORDER BY l.created_at DESC LIMIT ${Number(pageSize)} OFFSET ${(page - 1) * pageSize}`, p);
  return { items: rows, total: n, page, pageSize };
}

async function getOne(idOrCode, { userId } = {}) {
  const col = v.isUuid(idOrCode) ? 'l.id' : 'l.listing_code';
  const p = [idOrCode];
  let sql = `SELECT l.*, u.telegram_id, u.username, u.first_name FROM listings l JOIN users u ON u.id=l.user_id WHERE ${col}=$1`;
  if (userId) { p.push(userId); sql += ' AND l.user_id=$2'; }
  const { rows: [l] } = await query(sql, p);
  if (!l) throw new AppError('Listing not found', 404);
  const { rows: attachments } = await query('SELECT id, mime_type, size_bytes FROM listing_attachments WHERE listing_id=$1', [l.id]);
  const { rows: history } = await query('SELECT from_status, to_status, reason, created_at FROM listing_status_history WHERE listing_id=$1 ORDER BY created_at', [l.id]);
  return { row: l, attachments, history };
}

const TRANSITIONS = {
  review: ['pending_review'], approve: ['pending_review', 'under_review'], reject: ['pending_review', 'under_review'],
  pay: ['approved'], request_info: ['pending_review', 'under_review'],
};

async function adminAction(id, action, { amount, reason, note, adminTg }) {
  if (!TRANSITIONS[action]) throw new AppError('Unknown action');
  if (action === 'reject' && v.text(reason).length < 3) throw new AppError('A rejection reason is required');
  if (action === 'request_info' && v.text(note).length < 3) throw new AppError('Describe what information is needed');
  const l = await tx(async (c) => {
    const { rows: [l0] } = await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [id]);
    if (!l0) throw new AppError('Listing not found', 404);
    if (!TRANSITIONS[action].includes(l0.status)) throw new AppError(`Cannot ${action.replace('_', ' ')} a listing that is ${LISTING[l0.status]}`, 409, 'BAD_STATE');
    let to = l0.status;
    const set = { reviewed_by: String(adminTg) };
    if (action === 'review') to = 'under_review';
    if (action === 'request_info') { to = 'under_review'; set.admin_note = v.text(note); }
    if (action === 'reject') { to = 'rejected'; set.admin_decision = 'Rejected'; set.rejection_reason = v.text(reason); }
    if (action === 'approve') {
      const amt = amount != null && amount !== '' ? v.money(amount) : Number(l0.price_quote);
      if (!amt || amt <= 0) throw new AppError('Set a payment amount greater than zero (configure pricing or enter an amount)');
      await wallet.holdEarning(c, l0, amt);
      to = 'approved'; set.admin_decision = 'Approved'; set.payment_amount = r2(amt);
    }
    if (action === 'pay') {
      await wallet.releaseEarning(c, l0);
      to = 'paid'; set.paid_at = new Date();
    }
    const keys = Object.keys(set);
    const { rows: [l1] } = await c.query(
      `UPDATE listings SET status=$2, ${keys.map((k, i) => `${k}=$${i + 3}`).join(', ')} WHERE id=$1 RETURNING *`,
      [id, to, ...keys.map((k) => set[k])]);
    await c.query('INSERT INTO listing_status_history(listing_id, from_status, to_status, reason, changed_by) VALUES($1,$2,$3,$4,$5)', [id, l0.status, to, reason || note || null, 'admin:' + adminTg]);
    await audit.log(c, { adminTg, action: `listing_${action}`, targetType: 'listing', targetId: id, details: { code: l0.listing_code, amount, reason, note } });
    return l1;
  });
  const T = {
    review: ['Your listing is under review', [`Listing ID: ${l.listing_code}`, `Status: ${LISTING.under_review}`]],
    approve: ['Your listing was approved', [`Listing ID: ${l.listing_code}`, `Status: ${LISTING.approved}`, `Payment amount: ${money(l.payment_amount)}`, 'The amount will be added to your available balance once payment is completed.']],
    reject: ['Your listing has been reviewed', [`Listing ID: ${l.listing_code}`, `Status: ${LISTING.rejected}`, `Reason: ${l.rejection_reason}`, 'Please review the reason and submit a corrected listing if eligible.']],
    pay: ['Payment completed', [`Listing ID: ${l.listing_code}`, `Status: ${LISTING.paid}`, `${money(l.payment_amount)} has been added to your available balance.`]],
    request_info: ['More information needed', [`Listing ID: ${l.listing_code}`, `Status: ${LISTING.under_review}`, `Request: ${l.admin_note}`, 'Please contact support or submit a corrected listing.']],
  }[action];
  await notify.toUser(l.user_id, { type: `listing_${action}`, title: T[0], lines: T[1] });
  if (action === 'approve') await referrals.checkQualification(l.user_id).catch((e) => console.error('[referral]', e.message));
  return l;
}

module.exports = { clean, quote, create, parseBulk, createBulk, present, search, getOne, adminAction, GROUPS };
