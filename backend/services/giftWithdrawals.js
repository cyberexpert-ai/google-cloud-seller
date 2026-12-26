'use strict';
// Gift card as a withdrawal method. Funds move available -> hold on request, hold -> withdrawn on completion, hold -> available on reject/refund.
// Every state change is a guarded UPDATE inside one transaction with the wallet row locked, so a request can be paid or refunded exactly once.
// A gift card is "completed" ONLY after the admin typed the codes in (manual) or the provider returned a valid response (automatic).
const db = require('../db');
const wallet = require('./wallet');
const ids = require('./ids');
const providers = require('./providers');
const { encrypt, decrypt } = require('./crypto');
const { notify } = require('./notify');
const { AppError } = wallet;

const DEFAULTS = { enabled: false, min: 100, max: 10000, mode: 'manual', fee_flat: 0, fee_percent: 0 };
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

async function getSettings() {
  const s = { ...DEFAULTS, ...(await db.getSetting('giftcard_withdrawal', {})) };
  return { enabled: Boolean(s.enabled), min: Number(s.min), max: Number(s.max), mode: s.mode === 'automatic' ? 'automatic' : 'manual', fee_flat: Number(s.fee_flat) || 0, fee_percent: Number(s.fee_percent) || 0 };
}
async function saveSettings(b) {
  const min = Number(b.min); const max = Number(b.max); const flat = Number(b.fee_flat || 0); const pct = Number(b.fee_percent || 0);
  if (!(min > 0) || !(max >= min)) throw new AppError('Maximum must be greater than or equal to minimum, and minimum above 0');
  if (flat < 0 || pct < 0 || pct > 50) throw new AppError('Invalid processing fee');
  const v = { enabled: b.enabled === true || b.enabled === 'true', min, max, mode: b.mode === 'automatic' ? 'automatic' : 'manual', fee_flat: flat, fee_percent: pct };
  await db.setSetting('giftcard_withdrawal', v);
  return getSettings();
}
const feeOf = (value, s) => r2(s.fee_flat + (value * s.fee_percent) / 100);

async function options(userId) {
  const s = await getSettings();
  const bal = Number((await db.query('SELECT available FROM wallets WHERE user_id=$1', [userId])).rows[0]?.available || 0);
  const rows = (await db.query(`SELECT g.id,g.brand,g.name,g.description,g.price,g.max_per_order,g.image_path,g.image_url,g.is_custom,g.custom_min,g.custom_max,g.brand_id,b.slug,b.category,b.description AS bdesc
      FROM gift_cards g LEFT JOIN gift_brands b ON b.id=g.brand_id
     WHERE g.active AND g.for_withdrawal AND (g.stock IS NULL OR g.stock>0) AND ((NOT g.is_custom AND g.price>=$1 AND g.price<=$2) OR (g.is_custom AND g.custom_max>=$1 AND g.custom_min<=$2))
     ORDER BY g.sort_order, g.brand, g.is_custom, g.price`, [s.min, s.max])).rows;
  // One entry per brand with a single picture; the variants hang under it.
  const map = new Map();
  for (const c of rows) {
    const key = c.brand_id || c.brand;
    if (!map.has(key)) map.set(key, { key: String(key), name: c.brand, slug: c.slug || null, category: c.category || null, description: c.bdesc || null, image_url: c.image_url || (c.image_path ? `/media/${c.image_path}` : null), variants: [], custom: null });
    const e = map.get(key);
    if (c.is_custom) e.custom = { id: c.id, min: Math.max(Number(c.custom_min), s.min), max: Math.min(Number(c.custom_max), s.max) };
    else e.variants.push({ id: c.id, value: Number(c.price), max_per_order: c.max_per_order });
  }
  const brands = [...map.values()].filter((e) => e.variants.length || e.custom);
  return { enabled: s.enabled, min: s.min, max: s.max, mode: s.mode, fee_flat: s.fee_flat, fee_percent: s.fee_percent, balance: bal, categories: [...new Set(brands.map((e) => e.category).filter(Boolean))].sort(), brands };
}

async function quote(productId, qty, amount) {
  const s = await getSettings();
  const p = (await db.query('SELECT * FROM gift_cards WHERE id=$1 AND active AND for_withdrawal', [productId])).rows[0];
  if (!p) throw new AppError('This gift card is not available', 404);
  const q = Number(qty);
  if (!Number.isInteger(q) || q < 1) throw new AppError('Quantity must be a whole number of at least 1');
  if (q > p.max_per_order) throw new AppError(`You can request at most ${p.max_per_order} at a time`);
  let unit = Number(p.price);
  if (p.is_custom) {
    unit = Number(amount);
    if (!Number.isFinite(unit) || unit <= 0) throw new AppError('Enter a valid amount');
    if (!Number.isInteger(unit)) throw new AppError('Enter a whole rupee amount');
    if (unit < Number(p.custom_min) || unit > Number(p.custom_max)) throw new AppError(`Custom amount must be between ${Number(p.custom_min)} and ${Number(p.custom_max)}`);
  }
  const value = r2(unit * q);
  if (value < s.min) throw new AppError(`Minimum gift card withdrawal is ${s.min}`);
  if (value > s.max) throw new AppError(`Maximum gift card withdrawal is ${s.max}`);
  const fee = feeOf(value, s);
  return { settings: s, product: p, quantity: q, unit_value: unit, value, fee, total: r2(value + fee) };
}

async function request(userId, productId, qty, idempotencyKey, amount) {
  const q = await quote(productId, qty, amount);
  if (!q.settings.enabled) throw new AppError('Gift card withdrawal is currently disabled');
  const provider = q.product.provider_id ? await providers.gcGet(q.product.provider_id) : null;
  const auto = q.settings.mode === 'automatic' && provider && provider.enabled;
  const row = await db.tx(async (c) => {
    if (idempotencyKey) {
      const dup = (await c.query('SELECT * FROM gift_withdrawals WHERE user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey])).rows[0];
      if (dup) return { ...dup, duplicate: true };
    }
    const w = await wallet.lockWallet(c, userId);
    if (Number(w.available) < q.total) throw new AppError('Insufficient available balance');
    if (q.product.stock !== null) {
      const st = await c.query('UPDATE gift_cards SET stock=stock-$2, updated_at=now() WHERE id=$1 AND stock>=$2 RETURNING id', [q.product.id, q.quantity]);
      if (!st.rowCount) throw new AppError('Not enough stock');
    }
    const code = ids.mixedId(10);
    const ins = (await c.query(
      `INSERT INTO gift_withdrawals(withdrawal_code,user_id,gift_card_id,provider_id,card_name,quantity,unit_value,value,fee,total,mode,idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [code, userId, q.product.id, auto ? provider.id : null, q.product.is_custom ? `${q.product.brand} \u20B9${q.unit_value.toLocaleString('en-IN')} (custom)` : `${q.product.brand} ${q.product.name}`, q.quantity, q.unit_value, q.value, q.fee, q.total, auto ? 'automatic' : 'manual', idempotencyKey || null])).rows[0];
    await c.query('UPDATE wallets SET available=available-$2, hold=hold+$2, updated_at=now() WHERE user_id=$1', [userId, q.total]);
    await wallet.recordTxn(c, { userId, type: 'giftwd_hold', amount: q.total, reference: code, idempotencyKey: `gwhold:${ins.id}` });
    await notify(userId, 'giftwd_requested', 'Gift card withdrawal requested', `${code}: ${ins.card_name} x${ins.quantity}. ${q.total} was reserved (card value ${q.value}, fee ${q.fee}).`, { dedupeKey: `gw-req:${ins.id}`, q: c });
    return ins;
  });
  if (row.duplicate) return publicRow(row, false);
  if (row.mode === 'automatic') { try { return publicRow(await attemptProvider(row.id, null), false); } catch { /* failure is recorded on the row; admin decides */ } }
  return publicRow((await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [row.id])).rows[0], false);
}

const refFor = (w) => (w.ref_seq ? `${w.withdrawal_code}${w.ref_seq}` : w.withdrawal_code);
const inList = (csv, v) => String(csv || '').split(',').map((x) => x.trim()).filter(Boolean).includes(v);

/** Read a provider answer. Returns {state:'success'|'pending', items, ref}; throws ProviderError for a terminal failure or an unusable answer. */
function evaluate(cfgRow, json, quantity) {
  const c = cfgRow.config || {}; const map = c.map || {}; const st = c.status || {};
  const ref = providers.getPath(json, map.ref || 'reference');
  const refOut = ref ? String(ref).slice(0, 120) : null;
  if (map.status && (st.success || st.pending || st.failed)) {
    const v = String(providers.getPath(json, map.status) ?? '').toUpperCase();
    if (inList(st.pending, v)) return { state: 'pending', items: null, ref: refOut };
    if (inList(st.failed, v)) { const e = new providers.ProviderError(`Provider order ${v.toLowerCase()}`, { status: 200 }); e.terminal = true; throw e; }
    if (!inList(st.success, v)) throw new providers.ProviderError(`Unrecognised provider status "${v.slice(0, 30)}"`, { status: 200 });
  } else if (map.success) {
    const v = providers.getPath(json, map.success);
    if (!(v === true || v === 'true' || v === 1 || v === 'success' || v === 'SUCCESS')) throw new providers.ProviderError('Provider did not confirm success', { status: 200 });
  }
  const raw = providers.getPath(json, map.codes || 'codes');
  if (!Array.isArray(raw) || raw.length !== quantity) throw new providers.ProviderError('Provider response did not contain the expected gift card codes', { status: 200 });
  const cf = map.code_field || 'code'; const pf = map.pin_field || 'pin';
  const items = raw.map((x) => (x && typeof x === 'object' ? { code: String(x[cf] ?? x.code ?? x.number ?? '').trim(), pin: String(x[pf] ?? '').trim() } : { code: String(x ?? '').trim(), pin: '' }));
  if (items.some((i) => !i.code || i.code.length > 200 || i.pin.length > 100)) throw new providers.ProviderError('Provider returned an invalid gift card code', { status: 200 });
  return { state: 'success', items, ref: refOut };
}
const parseItems = (cfgRow, json, quantity) => { const r = evaluate(cfgRow, json, quantity); if (r.state !== 'success') throw new providers.ProviderError('Provider order is still processing', { status: 200 }); return r; };

/** Call the provider once for this request. The reference (Order ID) is the idempotency key, so a retry after a timeout cannot issue a second card on a provider that honours it. */
async function attemptProvider(id, adminId) {
  const claimed = (await db.query(
    `UPDATE gift_withdrawals SET provider_state='inflight', attempts=attempts+1, status='processing', processed_by=COALESCE($2,processed_by), updated_at=now()
     WHERE id=$1 AND status IN ('pending','processing') AND (provider_state IS NULL OR provider_state IN ('failed','unknown')) AND provider_id IS NOT NULL RETURNING *`, [id, adminId])).rows[0];
  if (!claimed) throw new AppError('This request cannot be sent to the provider now', 409);
  const prov = await providers.gcGet(claimed.provider_id);
  const sku = claimed.gift_card_id ? (await db.query('SELECT provider_sku, brand FROM gift_cards WHERE id=$1', [claimed.gift_card_id])).rows[0] : null;
  let res;
  try {
    if (!prov || !prov.enabled) throw new providers.ProviderError('Provider is disabled');
    const vars = { sku: sku?.provider_sku || '', brand: sku?.brand || '', quantity: claimed.quantity, unit_value: Number(claimed.unit_value), amount: Number(claimed.value), reference: refFor(claimed), request_id: require('crypto').randomUUID() };
    const body = prov.config.body_template ? providers.renderTemplate(prov.config.body_template, vars) : { sku: vars.sku, quantity: vars.quantity, reference: vars.reference };
    const json = await providers.requestJson(prov, 'purchase', body, { kind: 'giftcard', providerId: prov.id, reference: vars.reference, withdrawalId: claimed.id });
    res = evaluate(prov, json, claimed.quantity);
  } catch (e) { await markFailure(claimed, e); throw failureError(e); }
  return settle(claimed, res, adminId);
}

async function markFailure(w, e) {
  const unknown = e.outcome === 'timeout';
  await db.query(`UPDATE gift_withdrawals SET provider_state=$2, error=$3, status=$4, ref_seq=ref_seq+$5, updated_at=now() WHERE id=$1 AND status='processing'`,
    [w.id, unknown ? 'unknown' : 'failed', String(e.message).slice(0, 300), unknown ? 'processing' : 'pending', e.terminal ? 1 : 0]);
}
const failureError = (e) => new AppError(e.outcome === 'timeout' ? 'The provider did not answer in time. Check with the provider before retrying.' : `Provider error: ${e.message}`, 502);

async function settle(w, res, adminId) {
  if (res.state === 'pending') {
    await db.query(`UPDATE gift_withdrawals SET provider_state='pending_provider', provider_ref=COALESCE($2,provider_ref), error=NULL, status='processing', updated_at=now() WHERE id=$1`, [w.id, res.ref]);
    return (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [w.id])).rows[0];
  }
  return complete(w.id, res.items, { adminId, ref: res.ref, state: 'ok' });
}

/** Ask the provider for the state of an order it accepted earlier (GET status path). Never creates a new order. */
async function pollProvider(id, adminId) {
  const w = (await db.query(`UPDATE gift_withdrawals SET provider_state='inflight', updated_at=now() WHERE id=$1 AND status='processing' AND provider_state='pending_provider' AND provider_id IS NOT NULL RETURNING *`, [id])).rows[0];
  if (!w) throw new AppError('This request is not waiting for the provider', 409);
  const back = (msg) => db.query(`UPDATE gift_withdrawals SET provider_state='pending_provider', error=$2, updated_at=now() WHERE id=$1 AND provider_state='inflight'`, [id, msg ? String(msg).slice(0, 300) : null]);
  const prov = await providers.gcGet(w.provider_id); let res;
  try {
    if (!prov || !prov.enabled) throw new providers.ProviderError('Provider is disabled');
    const json = await providers.requestJson(prov, 'status', null, { kind: 'giftcard', providerId: prov.id, reference: refFor(w), withdrawalId: w.id, method: 'GET', vars: { reference: refFor(w), id: w.provider_ref || '' } });
    res = evaluate(prov, json, w.quantity);
  } catch (e) {
    if (e.terminal) { await db.query(`UPDATE gift_withdrawals SET provider_state='failed', status='pending', ref_seq=ref_seq+1, error=$2, updated_at=now() WHERE id=$1`, [id, e.message]); throw failureError(e); }
    await back(e.message); throw failureError(e);
  }
  if (res.state === 'pending') { await back(null); return (await db.query('SELECT * FROM gift_withdrawals WHERE id=$1', [id])).rows[0]; }
  return complete(id, res.items, { adminId, ref: res.ref, state: 'ok' });
}

/** Background check, called every couple of minutes by the server. */
async function pollAllPending() {
  const rows = (await db.query(`SELECT id FROM gift_withdrawals WHERE status='processing' AND provider_state='pending_provider' AND updated_at < now() - interval '60 seconds' ORDER BY updated_at LIMIT 20`)).rows;
  for (const r of rows) { try { await pollProvider(r.id, null); } catch { /* recorded on the row */ } }
  return rows.length;
}

/** Mark completed. Used by manual entry and by confirmed provider success. Exactly once. */
async function complete(id, items, { adminId = null, ref = null, state = null, force = false } = {}) {
  return db.tx(async (c) => {
    const w = (await c.query('SELECT * FROM gift_withdrawals WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!w) throw new AppError('Request not found', 404);
    if (!['pending', 'processing'].includes(w.status)) throw new AppError(`Request is already ${w.status}`, 409);
    if (w.provider_state === 'inflight' && state !== 'ok') throw new AppError('A provider call is in progress for this request', 409);
    if (w.provider_state === 'pending_provider' && state !== 'ok' && !force) throw new AppError('The provider is still processing this order. Check its status instead of entering a code by hand.', 409);
    if (!Array.isArray(items) || items.length !== w.quantity) throw new AppError(`Expected ${w.quantity} gift card code(s)`);
    await wallet.lockWallet(c, w.user_id);
    await c.query(`UPDATE gift_withdrawals SET status='completed', provider_state=COALESCE($5,provider_state), codes_encrypted=$2, provider_ref=COALESCE($3,provider_ref), error=NULL, processed_by=COALESCE($4,processed_by), completed_at=now(), updated_at=now() WHERE id=$1`,
      [w.id, encrypt({ items }), ref, adminId, state]);
    await c.query('UPDATE wallets SET hold=hold-$2, withdrawn=withdrawn+$2, updated_at=now() WHERE user_id=$1', [w.user_id, w.total]);
    await wallet.recordTxn(c, { userId: w.user_id, type: 'giftwd_paid', amount: w.total, reference: w.withdrawal_code, idempotencyKey: `gwpaid:${w.id}` });
    await notify(w.user_id, 'giftwd_completed', 'Gift card ready', `${w.withdrawal_code}: your ${w.card_name} is ready. Open Gift Card Withdrawal to view the code.`, { dedupeKey: `gw-done:${w.id}`, q: c });
    return (await c.query('SELECT * FROM gift_withdrawals WHERE id=$1', [w.id])).rows[0];
  });
}

/** Release the reserved balance exactly once. finalStatus: 'rejected' | 'refunded'. */
async function release(id, finalStatus, { adminId, reason, force = false }) {
  if (!reason || !String(reason).trim()) throw new AppError('A reason is required');
  return db.tx(async (c) => {
    const w = (await c.query('SELECT * FROM gift_withdrawals WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!w) throw new AppError('Request not found', 404);
    if (!['pending', 'processing'].includes(w.status)) throw new AppError(`Request is already ${w.status}`, 409);
    if (w.provider_state === 'inflight') throw new AppError('A provider call is in progress for this request', 409);
    if (w.provider_state === 'pending_provider' && !force) throw new AppError('The provider accepted this order and is still processing it. Check its status first; only force a refund if the provider confirms it failed.', 409);
    await wallet.lockWallet(c, w.user_id);
    await c.query(`UPDATE gift_withdrawals SET status=$2, rejection_reason=$3, processed_by=$4, updated_at=now() WHERE id=$1`, [w.id, finalStatus, String(reason).slice(0, 300), adminId]);
    await c.query('UPDATE wallets SET hold=hold-$2, available=available+$2, updated_at=now() WHERE user_id=$1', [w.user_id, w.total]);
    await wallet.recordTxn(c, { userId: w.user_id, type: 'giftwd_release', amount: w.total, reference: w.withdrawal_code, idempotencyKey: `gwrel:${w.id}` });
    if (w.gift_card_id) await c.query('UPDATE gift_cards SET stock = CASE WHEN stock IS NULL THEN NULL ELSE stock+$2 END WHERE id=$1', [w.gift_card_id, w.quantity]);
    await notify(w.user_id, 'giftwd_released', finalStatus === 'rejected' ? 'Gift card withdrawal rejected' : 'Gift card withdrawal refunded', `${w.withdrawal_code}: ${w.total} was returned to your balance. Reason: ${String(reason).slice(0, 300)}`, { dedupeKey: `gw-rel:${w.id}`, q: c });
    return (await c.query('SELECT * FROM gift_withdrawals WHERE id=$1', [w.id])).rows[0];
  });
}

/** Admin actions: processing | complete (manual codes) | provider (send to provider / retry) | reject | refund */
async function adminAction(id, action, { adminId, reason, codes, force = false }) {
  if (action === 'processing') {
    const r = await db.query(`UPDATE gift_withdrawals SET status='processing', processed_by=$2, updated_at=now() WHERE id=$1 AND status='pending' RETURNING *`, [id, adminId]);
    if (!r.rowCount) throw new AppError('Only pending requests can be set to processing', 409);
    return r.rows[0];
  }
  if (action === 'complete') return complete(id, parseManual(codes), { adminId, force });
  if (action === 'provider') return attemptProvider(id, adminId);
  if (action === 'provider_status') return pollProvider(id, adminId);
  if (action === 'reject') return release(id, 'rejected', { adminId, reason, force });
  if (action === 'refund') return release(id, 'refunded', { adminId, reason, force });
  throw new AppError('Unknown action');
}
/** codes: array of {code,pin} or text lines "CODE" / "CODE|PIN". */
function parseManual(codes) {
  const arr = Array.isArray(codes) ? codes : String(codes || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [code, pin] = l.split('|'); return { code, pin }; });
  const items = arr.map((x) => ({ code: String(x.code || '').trim(), pin: String(x.pin || '').trim() }));
  if (!items.length || items.some((i) => !i.code || i.code.length > 200 || i.pin.length > 100)) throw new AppError('Enter every gift card code (one per line, optional PIN as CODE|PIN)');
  return items;
}

function publicRow(w, withCodes) {
  const o = { id: w.id, code: w.withdrawal_code, card_name: w.card_name, quantity: w.quantity, value: Number(w.value), fee: Number(w.fee), total: Number(w.total), status: w.status, mode: w.mode, rejection_reason: w.rejection_reason || null, created_at: w.created_at, completed_at: w.completed_at };
  if (withCodes && w.status === 'completed' && w.codes_encrypted) o.items = decrypt(w.codes_encrypted).items;
  return o;
}
async function listForUser(userId) {
  return (await db.query('SELECT * FROM gift_withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [userId])).rows.map((w) => publicRow(w, true));
}
/** Admin list: never includes codes or PINs. */
async function listForAdmin(status) {
  const ok = ['pending', 'processing', 'completed', 'rejected', 'refunded'].includes(status);
  const rows = (await db.query(`SELECT g.*, u.email, p.name AS provider_name FROM gift_withdrawals g JOIN users u ON u.id=g.user_id LEFT JOIN gift_card_providers p ON p.id=g.provider_id ${ok ? 'WHERE g.status=$1' : ''} ORDER BY g.created_at DESC LIMIT 300`, ok ? [status] : [])).rows;
  return rows.map((g) => ({ ...publicRow(g, false), email: g.email, provider_name: g.provider_name, provider_state: g.provider_state, attempts: g.attempts, error: g.error, provider_ref: g.provider_ref }));
}

module.exports = { getSettings, saveSettings, options, quote, request, adminAction, listForUser, listForAdmin, attemptProvider, pollProvider, pollAllPending, evaluate, complete, release, parseItems, parseManual, feeOf };
