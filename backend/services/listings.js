'use strict';
// Single submission pipeline used by website, Seller Bot and bulk upload. No credentials are collected.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../db');
const config = require('../../config');
const { computePrice } = require('./pricing');
const { fingerprint, validateIdentity } = require('./bulk');
const wallet = require('./wallet');
const { notify } = require('./notify');
const referrals = require('./referrals');
const realtime = require('./realtime');

const { AppError } = wallet;
const MIME = { 'image/png': ['89504e47'], 'image/jpeg': ['ffd8ff'], 'image/webp': ['52494646'] };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

async function activeRules(q = db.pool) { return (await q.query('SELECT * FROM pricing_rules WHERE active')).rows; }

function validateScreenshot(buffer, mime, maxMb = 5) {
  if (!MIME[mime]) throw new AppError('Screenshot must be PNG, JPEG or WebP');
  if (!buffer || !buffer.length) throw new AppError('Screenshot is required');
  if (buffer.length > maxMb * 1024 * 1024) throw new AppError(`Screenshot must be under ${maxMb} MB`);
  const magic = buffer.subarray(0, 4).toString('hex');
  if (!MIME[mime].some((m) => magic.startsWith(m))) throw new AppError('File content does not match its type');
}

function saveScreenshot(buffer, mime) {
  const dir = path.join(config.storageDir, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${EXT[mime]}`;
  fs.writeFileSync(path.join(dir, name), buffer);
  require('./filestore').persist(path.join(dir, name));
  return `screenshots/${name}`;
}

async function quote(categoryCode, serviceDate) {
  return computePrice(await activeRules(), categoryCode, serviceDate || null);
}

async function addHistory(client, listingId, from, to, note, actor) {
  await client.query('INSERT INTO listing_status_history(listing_id,from_status,to_status,note,actor) VALUES ($1,$2,$3,$4,$5)', [listingId, from, to, note || null, actor || 'system']);
}

async function activeFields(q = db.pool) { return Object.fromEntries((await q.query('SELECT * FROM listing_fields WHERE enabled ORDER BY sort_order')).rows.map((f) => [f.field_key, f])); }

/** Validates admin-defined custom fields and returns the cleaned {key: value} object stored in listings.extra. */
function checkExtra(defs, extra) {
  const out = {};
  for (const f of Object.values(defs)) {
    if (f.system) continue;
    let v = extra && extra[f.field_key] != null ? String(extra[f.field_key]).trim() : '';
    if (!v) { if (f.required) throw new AppError(`${f.label} is required`); continue; }
    if (v.length > 1000) throw new AppError(`${f.label} is too long`);
    if (f.field_type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) throw new AppError(`${f.label} must be a valid email`);
    if (f.field_type === 'number' && !Number.isFinite(Number(v))) throw new AppError(`${f.label} must be a number`);
    if (f.field_type === 'date' && Number.isNaN(Date.parse(v))) throw new AppError(`${f.label} must be a date`);
    if (f.field_type === 'select' && !(f.options || []).includes(v)) throw new AppError(`${f.label}: choose one of the listed options`);
    out[f.field_key] = v;
  }
  return out;
}

async function createListing(userId, { extra = null, categoryCode, email, firstName, surname, serviceName, description, serviceDate, screenshot, source = 'web', fingerprintOverride, batchId = null, priceInfo = null }) {
  if (await db.getSetting('submissions_open', true) === false) throw new AppError('Submissions are currently closed');
  const rules = await activeRules();
  const p = priceInfo || computePrice(rules, categoryCode, serviceDate || null);
  if (!p.eligible) throw new AppError(p.reason || 'Not eligible');
  const defs = await activeFields();
  const need = (k) => Boolean(defs[k]) && (defs[k].required || Boolean(k === 'first_name' ? firstName : surname));
  const idErrors = validateIdentity({ email, first_name: need('first_name') ? firstName : 'Aa', surname: need('surname') ? surname : 'Aa' });
  if (idErrors.length) throw new AppError(`Invalid details: ${idErrors.join(', ')}`);
  email = String(email).trim().toLowerCase(); firstName = String(firstName || '').trim() || null; surname = String(surname || '').trim() || null;
  const cleanExtra = batchId ? {} : checkExtra(defs, extra);
  const rule = rules.find((r) => r.category_code === categoryCode);
  const name = serviceName || rule.category_name;
  const fp = fingerprintOverride || fingerprint({ category_code: categoryCode, email });
  let attachment = null;
  if (screenshot) {
    validateScreenshot(screenshot.buffer, screenshot.mime, Number(await db.getSetting('max_screenshot_mb', 5)));
    attachment = { path: saveScreenshot(screenshot.buffer, screenshot.mime), mime: screenshot.mime, size: screenshot.buffer.length };
  } else if (!batchId && (!defs.screenshot || defs.screenshot.required)) throw new AppError('One screenshot is required');

  const dup = (await db.query(`SELECT 1 FROM listings WHERE fingerprint=$1 AND status<>'rejected'`, [fp])).rowCount;
  if (dup) throw new AppError('A listing for this email and category already exists', 409);

  return db.tx(async (c) => {
    const code = require('./ids').mixedId(10);
    const l = (await c.query(
      `INSERT INTO listings(listing_code,user_id,category_code,service_name,description,contact_email,first_name,surname,service_created_at,price,pricing_snapshot,fingerprint,source,bulk_batch_id,extra)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [code, userId, categoryCode, name, description || null, email, firstName, surname, serviceDate || null, p.price, JSON.stringify(p.snapshot), fp, source, batchId, JSON.stringify(cleanExtra)])).rows[0];
    if (attachment) await c.query('INSERT INTO listing_attachments(listing_id,file_path,mime_type,size_bytes) VALUES ($1,$2,$3,$4)', [l.id, attachment.path, attachment.mime, attachment.size]);
    await addHistory(c, l.id, null, 'pending', `Submitted via ${source}`, 'user');
    await notify(userId, 'listing_submitted', 'Listing submitted', `${code} (${name}) is pending review. Quoted price: ${p.price}.`, { dedupeKey: `lst-new:${l.id}`, q: c });
    return l;
  }).then((l) => { realtime.toAdmins('listing:new', { id: l.id, code: l.listing_code }); realtime.toUser(userId, 'listing:update', { id: l.id }); return l; });
}

async function bulkCreate(userId, validRows, batchId) {
  const out = { created: [], failed: [] };
  for (const r of validRows) {
    try {
      out.created.push(await createListing(userId, {
        categoryCode: r.category_code, email: r.email, firstName: r.first_name, surname: r.surname, description: r.description, serviceDate: r.service_date,
        source: 'bulk', fingerprintOverride: r.fingerprint, batchId, priceInfo: { eligible: true, price: r.price, snapshot: r.snapshot },
      }));
    } catch (e) { out.failed.push({ row: r.row, error: e.message }); }
  }
  return out;
}

async function setStatus(listingId, status, { adminId = null, reason = null, amount = null } = {}) {
  const l = await db.tx(async (c) => {
    const cur = (await c.query('SELECT * FROM listings WHERE id=$1 FOR UPDATE', [listingId])).rows[0];
    if (!cur) throw new AppError('Listing not found', 404);
    const allowed = { pending: ['under_review', 'approved', 'rejected'], under_review: ['approved', 'rejected'], approved: ['paid', 'rejected'], rejected: ['under_review'], paid: [] };
    if (!allowed[cur.status].includes(status)) throw new AppError(`Cannot move ${cur.status} -> ${status}`, 409);
    if (status === 'rejected' && !reason) throw new AppError('Rejection reason required');
    const price = amount != null ? Number(amount) : Number(cur.price);
    if (!(price >= 0)) throw new AppError('Invalid amount');
    await c.query(`UPDATE listings SET status=$2, rejection_reason=$3, price=$4, paid_at=CASE WHEN $2='paid' THEN now() ELSE paid_at END, updated_at=now() WHERE id=$1`,
      [listingId, status, status === 'rejected' ? reason : null, price]);
    await addHistory(c, listingId, cur.status, status, reason, adminId ? `admin:${adminId}` : 'system');
    const titles = { under_review: ['Listing under review', `${cur.listing_code} is now under review.`], approved: ['Listing approved', `${cur.listing_code} approved. Payment amount: ${price}.`], rejected: ['Listing rejected', `${cur.listing_code} rejected. Reason: ${reason}`], paid: ['Payment completed', `${cur.listing_code}: ${price} added to your wallet.`] };
    await notify(cur.user_id, `listing_${status}`, titles[status][0], titles[status][1], { dedupeKey: `lst-${status}:${listingId}`, q: c });
    if (status === 'paid') {
      const t = await wallet.credit(c, cur.user_id, price, 'listing_payment', { listingId, idempotencyKey: `lstpay:${listingId}` });
      if (t) await notify(cur.user_id, 'payment_completed', 'Payment completed', `Transaction ${t.txn_code} for ${cur.listing_code}, amount ${price}.`, { dedupeKey: `pay:${listingId}`, q: c });
      await referrals.checkQualification(c, cur.user_id);
    }
    return (await c.query('SELECT * FROM listings WHERE id=$1', [listingId])).rows[0];
  }).catch((e) => { if (e.code === '23505') throw new AppError('Another active listing already exists for this email and category', 409); throw e; });
  realtime.toUser(l.user_id, 'listing:update', { id: l.id, status: l.status });
  return l;
}

const SORTS = { created_at: 'l.created_at', price: 'l.price', status: 'l.status' };
async function listForUser(userId, { status, q, sort = 'created_at', dir = 'desc', page = 1, pageSize = 10, category, from, to } = {}) {
  const where = ['l.user_id=$1']; const p = [userId];
  if (status && status !== 'all') { p.push(status); where.push(`l.status=$${p.length}`); }
  if (category) { p.push(category); where.push(`l.category_code=$${p.length}`); }
  if (from) { p.push(from); where.push(`l.created_at>=$${p.length}`); }
  if (to) { p.push(to); where.push(`l.created_at<=$${p.length}`); }
  if (q) { p.push(`%${q}%`); where.push(`(l.listing_code ILIKE $${p.length} OR l.service_name ILIKE $${p.length})`); }
  const order = `${SORTS[sort] || SORTS.created_at} ${dir === 'asc' ? 'ASC' : 'DESC'}`;
  const total = (await db.query(`SELECT count(*) FROM listings l WHERE ${where.join(' AND ')}`, p)).rows[0].count;
  p.push(Math.min(Number(pageSize) || 10, 50), (Math.max(Number(page) || 1, 1) - 1) * (Math.min(Number(pageSize) || 10, 50)));
  const rows = (await db.query(
    `SELECT l.id,l.listing_code,l.service_name,l.category_code,l.contact_email,l.first_name,l.surname,l.status,l.price,l.rejection_reason,l.paid_at,l.created_at,
            (SELECT file_path FROM listing_attachments a WHERE a.listing_id=l.id AND is_primary) screenshot
       FROM listings l WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT $${p.length - 1} OFFSET $${p.length}`, p)).rows;
  return { total: Number(total), rows };
}

async function getForUser(userId, id) {
  const l = (await db.query(`SELECT l.*, (SELECT file_path FROM listing_attachments a WHERE a.listing_id=l.id AND is_primary) screenshot FROM listings l WHERE l.user_id=$1 AND (l.id::text=$2 OR l.listing_code=$2)`, [userId, id])).rows[0];
  if (!l) return null;
  l.history = (await db.query('SELECT from_status,to_status,note,created_at FROM listing_status_history WHERE listing_id=$1 ORDER BY created_at', [l.id])).rows;
  delete l.fingerprint;
  return l;
}

module.exports = { quote, createListing, bulkCreate, setStatus, listForUser, getForUser, validateScreenshot, activeRules, activeFields, checkExtra };
