'use strict';
// All money movement goes through here: single transaction, SELECT ... FOR UPDATE on the wallet row,
// and idempotency keys on transactions/withdrawals to prevent duplicate credits/payouts.
const db = require('../db');
const { encrypt, decrypt, maskAccount } = require('./crypto');
const { notify } = require('./notify');
const ids = require('./ids');
const features = require('./features');

class AppError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

async function lockWallet(client, userId) {
  await client.query('INSERT INTO wallets(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  return (await client.query('SELECT * FROM wallets WHERE user_id=$1 FOR UPDATE', [userId])).rows[0];
}

async function recordTxn(client, { userId, type, amount, listingId = null, withdrawalId = null, reference = null, idempotencyKey = null }) {
  const code = ids.mixedId(10);
  const r = await client.query(
    `INSERT INTO transactions(txn_code,user_id,type,amount,listing_id,withdrawal_id,reference,idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [code, userId, type, amount, listingId, withdrawalId, reference, idempotencyKey]);
  return r.rows[0] || null; // null => duplicate request, nothing applied
}

/** Credit available balance. Returns null if the idempotencyKey was already used. */
async function credit(client, userId, amount, type, opts = {}) {
  if (!(amount > 0)) throw new AppError('Amount must be positive');
  await lockWallet(client, userId);
  const t = await recordTxn(client, { userId, type, amount, ...opts });
  if (!t) return null;
  await client.query(
    `UPDATE wallets SET available=available+$2, lifetime_earnings=lifetime_earnings+$2, updated_at=now() WHERE user_id=$1`, [userId, amount]);
  return t;
}

async function adminAdjust(client, userId, amount, direction, reason, adminId) {
  const w = await lockWallet(client, userId);
  if (direction === 'debit' && Number(w.available) < amount) throw new AppError('Insufficient available balance');
  const t = await recordTxn(client, { userId, type: direction === 'credit' ? 'admin_credit' : 'admin_debit', amount, reference: reason });
  await client.query(
    direction === 'credit'
      ? 'UPDATE wallets SET available=available+$2, lifetime_earnings=lifetime_earnings+$2, updated_at=now() WHERE user_id=$1'
      : 'UPDATE wallets SET available=available-$2, updated_at=now() WHERE user_id=$1', [userId, amount]);
  return t;
}

async function getWallet(userId) {
  await db.query('INSERT INTO wallets(user_id) VALUES ($1) ON CONFLICT DO NOTHING', [userId]);
  const w = (await db.query('SELECT * FROM wallets WHERE user_id=$1', [userId])).rows[0];
  const pend = (await db.query(`SELECT COALESCE(SUM(amount),0) s FROM withdrawals WHERE user_id=$1 AND status IN ('pending','processing','approved')`, [userId])).rows[0].s;
  return { available: Number(w.available), hold: Number(w.hold), withdrawn: Number(w.withdrawn), lifetime: Number(w.lifetime_earnings), pending_withdrawals: Number(pend), total_earnings: Number(w.lifetime_earnings) };
}

async function saveBankAccount(userId, { method, holderName, accountNumber, bankName, ifsc, upi }) {
  const supported = await db.getSetting('supported_payment_methods', ['bank', 'upi']);
  if (!supported.includes(method)) throw new AppError('This payout method is not available');
  let details; let masked; let verifiedName = null; let verifyStatus = 'unchecked';
  if (method === 'bank') {
    if (!holderName || !bankName || !/^\d{6,20}$/.test(accountNumber || '') || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test((ifsc || '').toUpperCase())) throw new AppError('Invalid bank details');
    const ic = await require('./ifsc').lookup(ifsc);
    if (ic.status === 'invalid') throw new AppError(ic.message || 'Invalid IFSC');
    verifiedName = ic.status === 'ok' ? [ic.bank, ic.branch].filter(Boolean).join(' - ') : null; verifyStatus = ic.status === 'ok' ? 'ifsc_verified' : 'format_only';
    details = { bankName, accountNumber, ifsc: ifsc.toUpperCase() };
    masked = `${bankName} ${maskAccount(accountNumber)}`;
  } else if (method === 'upi') {
    if (!holderName) throw new AppError('Account holder name is required');
    const v = await require('./upi').verify(upi);
    if (!v.valid) throw new AppError(v.reason || 'Invalid UPI ID');
    upi = String(upi).trim().toLowerCase(); verifiedName = v.name; verifyStatus = v.checked ? 'verified' : 'format_only';
    details = { upi }; masked = upi.replace(/^(.{2}).*(@.*)$/, '$1***$2');
  } else throw new AppError('Unknown method');
  const r = await db.query(
    `INSERT INTO bank_accounts(user_id,method,holder_name,encrypted_details,masked,verified_name,verify_status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, method, holder_name, masked, verified_name, verify_status`,
    [userId, method, holderName, encrypt(details), masked, verifiedName, verifyStatus]);
  return r.rows[0];
}

async function requestWithdrawal(userId, bankAccountId, amount, idempotencyKey) {
  amount = Number(amount);
  const min = Number(await db.getSetting('min_withdrawal', 100));
  const max = Number(await db.getSetting('max_withdrawal', 50000));
  if (!(await features.isEnabled('withdrawals'))) throw new AppError('Withdrawals are currently disabled');
  const gstCfg = await features.gstSettings();
  const ch = features.withdrawalCharges(amount, await features.feeConfig(), gstCfg.onWithdrawal ? gstCfg.percent : 0);
  const fee = ch.fee; const gst = ch.gst; const net = ch.net;
  if (!(net > 0)) throw new AppError('Amount is too small after fee and GST');
  if (!(amount >= min)) throw new AppError(`Minimum withdrawal is ${min}`);
  if (amount > max) throw new AppError(`Maximum withdrawal is ${max}`);
  const w = await db.tx(async (c) => {
    const acct = (await c.query('SELECT id, method FROM bank_accounts WHERE id=$1 AND user_id=$2', [bankAccountId, userId])).rows[0];
    if (!acct) throw new AppError('Payout account not found', 404);
    const enabledMethods = await db.getSetting('supported_payment_methods', ['bank', 'upi'], c);
    if (!enabledMethods.includes(acct.method)) throw new AppError(`${acct.method.toUpperCase()} withdrawals are not available right now`);
    if (idempotencyKey) {
      const dup = (await c.query('SELECT * FROM withdrawals WHERE idempotency_key=$1 AND user_id=$2', [idempotencyKey, userId])).rows[0];
      if (dup) return dup;
    }
    const wallet = await lockWallet(c, userId);
    if (Number(wallet.available) < amount) throw new AppError('Insufficient available balance');
    const code = ids.mixedId(10);
    const row = (await c.query(
      `INSERT INTO withdrawals(withdrawal_code,user_id,bank_account_id,amount,fee,idempotency_key,order_id,gst_amount,net_amount,platform_fee,rbi_fee) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [code, userId, bankAccountId, amount, fee, idempotencyKey || null, ids.orderId(), gst, net, ch.platform, ch.rbi])).rows[0];
    await c.query('UPDATE wallets SET available=available-$2, hold=hold+$2, updated_at=now() WHERE user_id=$1', [userId, amount]);
    await recordTxn(c, { userId, type: 'withdrawal_hold', amount, withdrawalId: row.id, idempotencyKey: `wdhold:${row.id}` });
    await notify(userId, 'withdrawal_requested', 'Withdrawal requested', `${code} for ${amount} is pending review. You will receive ${net} after platform fee ${ch.platform}, RBI fee ${ch.rbi} and GST ${gst}.`, { dedupeKey: `wd-req:${row.id}`, q: c });
    return row;
  });
  return w;
}

/** Admin processing. action: processing | approve | reject | paid */
async function processWithdrawal(withdrawalId, action, { adminId, reason, reference, proofPath = null }) {
  return db.tx(async (c) => {
    const w = (await c.query('SELECT * FROM withdrawals WHERE id=$1 FOR UPDATE', [withdrawalId])).rows[0];
    if (!w) throw new AppError('Withdrawal not found', 404);
    await lockWallet(c, w.user_id);
    const final = ['paid', 'rejected'];
    if (final.includes(w.status)) throw new AppError(`Withdrawal already ${w.status}`, 409);
    if (action === 'processing' && w.status === 'pending') {
      await c.query(`UPDATE withdrawals SET status='processing', processed_by=$2, updated_at=now() WHERE id=$1`, [w.id, adminId]);
      await notify(w.user_id, 'withdrawal_processing', 'Withdrawal processing', `${w.withdrawal_code} is being processed.`, { dedupeKey: `wd-proc:${w.id}`, q: c });
    } else if (action === 'approve' && ['pending', 'processing'].includes(w.status)) {
      await c.query(`UPDATE withdrawals SET status='approved', processed_by=$2, updated_at=now() WHERE id=$1`, [w.id, adminId]);
      await notify(w.user_id, 'withdrawal_approved', 'Withdrawal approved', `${w.withdrawal_code} was approved and will be paid soon.`, { dedupeKey: `wd-appr:${w.id}`, q: c });
    } else if (action === 'reject') {
      if (!reason) throw new AppError('Rejection reason required');
      await c.query(`UPDATE withdrawals SET status='rejected', rejection_reason=$2, processed_by=$3, updated_at=now() WHERE id=$1`, [w.id, reason, adminId]);
      await c.query('UPDATE wallets SET hold=hold-$2, available=available+$2, updated_at=now() WHERE user_id=$1', [w.user_id, w.amount]);
      await recordTxn(c, { userId: w.user_id, type: 'withdrawal_release', amount: w.amount, withdrawalId: w.id, idempotencyKey: `wdrel:${w.id}` });
      await notify(w.user_id, 'withdrawal_rejected', 'Withdrawal rejected', `${w.withdrawal_code} rejected. Reason: ${reason}`, { dedupeKey: `wd-rej:${w.id}`, q: c });
    } else if (action === 'paid' && w.status === 'approved') {
      if (!reference) throw new AppError('Payment reference required');
      await c.query(`UPDATE withdrawals SET status='paid', payment_reference=$2, paid_at=now(), processed_by=$3, proof_path=COALESCE($4,proof_path), updated_at=now() WHERE id=$1`, [w.id, reference, adminId, proofPath]);
      await c.query(`INSERT INTO background_jobs(type,payload) VALUES ('channel_post',$1)`, [JSON.stringify({ kind: 'withdrawal', id: w.id })]);
      await c.query('UPDATE wallets SET hold=hold-$2, withdrawn=withdrawn+$2, updated_at=now() WHERE user_id=$1', [w.user_id, w.amount]);
      await recordTxn(c, { userId: w.user_id, type: 'withdrawal_paid', amount: w.amount, withdrawalId: w.id, reference, idempotencyKey: `wdpaid:${w.id}` });
      const acct = (await c.query('SELECT masked, holder_name FROM bank_accounts WHERE id=$1', [w.bank_account_id])).rows[0];
      await notify(w.user_id, 'withdrawal_paid', 'Withdrawal paid', `${w.withdrawal_code}: ${w.amount} sent to ${acct.masked} (${acct.holder_name}). Reference: ${reference}`, { dedupeKey: `wd-paid:${w.id}`, q: c });
    } else throw new AppError(`Cannot ${action} a ${w.status} withdrawal`, 409);
    return (await c.query('SELECT * FROM withdrawals WHERE id=$1', [w.id])).rows[0];
  });
}

async function revealAccountForAdmin(bankAccountId) { // only called from finance-authorised, audited route
  const r = (await db.query('SELECT * FROM bank_accounts WHERE id=$1', [bankAccountId])).rows[0];
  if (!r) return null;
  return { holder_name: r.holder_name, method: r.method, ...decrypt(r.encrypted_details) };
}

module.exports = { AppError, recordTxn, lockWallet, credit, adminAdjust, getWallet, saveBankAccount, requestWithdrawal, processWithdrawal, revealAccountForAdmin };
