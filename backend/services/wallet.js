const crypto = require('crypto');
const { query, tx } = require('../db');
const { AppError } = require('../errors');
const settings = require('./settings');
const { encrypt, decrypt, maskAccount, maskUpi, sha256 } = require('./crypto');
const audit = require('./audit');
const notify = require('./notify');
const v = require('../validators');
const { r2, money } = require('./util');

async function lockWallet(c, userId) {
  await c.query('INSERT INTO wallets(user_id) VALUES($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const { rows } = await c.query('SELECT * FROM wallets WHERE user_id=$1 FOR UPDATE', [userId]);
  return rows[0];
}

// idempotency_key makes every money movement happen at most once, even on retries/double clicks.
async function addTx(c, t) {
  const { rows } = await c.query(
    `INSERT INTO transactions(user_id, type, direction, amount, status, description, ref_type, ref_id, idempotency_key)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [t.userId, t.type, t.direction, t.amount, t.status || 'completed', t.description, t.refType || null, t.refId || null, t.key || crypto.randomUUID()]
  );
  if (!rows[0]) throw new AppError('This operation was already processed', 409, 'DUPLICATE_OP');
  return rows[0];
}

const present = (w) => ({
  available: Number(w.available),
  hold: Number(w.hold),
  withdrawn: Number(w.withdrawn),
  pending_withdrawals: Number(w.pending_withdrawal),
  lifetime_earnings: Number(w.total_earned),
  total_earnings: r2(Number(w.total_earned) - Number(w.hold)),
});

async function getWallet(userId) {
  await query('INSERT INTO wallets(user_id) VALUES($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  const { rows } = await query('SELECT * FROM wallets WHERE user_id=$1', [userId]);
  return present(rows[0]);
}

// ---- listing earnings: approved -> hold, paid -> available ----
async function holdEarning(c, listing, amount) {
  await lockWallet(c, listing.user_id);
  await c.query('UPDATE wallets SET hold = hold + $2, total_earned = total_earned + $2 WHERE user_id=$1', [listing.user_id, amount]);
  await addTx(c, { userId: listing.user_id, type: 'listing_earning', direction: 'credit', amount, status: 'pending',
    description: `Listing ${listing.listing_code} approved (on hold until payment)`, refType: 'listing', refId: listing.id, key: `earn:${listing.id}` });
}
async function releaseEarning(c, listing) {
  await lockWallet(c, listing.user_id);
  const amount = Number(listing.payment_amount);
  await c.query('UPDATE wallets SET hold = hold - $2, available = available + $2 WHERE user_id=$1', [listing.user_id, amount]);
  const res = await c.query(
    `UPDATE transactions SET status='completed', description=$2 WHERE idempotency_key=$1 AND status='pending'`,
    [`earn:${listing.id}`, `Listing ${listing.listing_code} paid`]);
  if (!res.rowCount) throw new AppError('This listing payment was already processed', 409, 'DUPLICATE_OP');
}
async function creditReferral(c, userId, amount, rewardId) {
  await lockWallet(c, userId);
  await c.query('UPDATE wallets SET available = available + $2, total_earned = total_earned + $2 WHERE user_id=$1', [userId, amount]);
  await addTx(c, { userId, type: 'referral_reward', direction: 'credit', amount, description: 'Referral reward', refType: 'referral_reward', refId: rewardId, key: `ref:${rewardId}` });
}

// ---- admin balance adjustment ----
async function adminAdjust(userId, delta, reason, adminTg) {
  delta = r2(delta);
  if (!delta) throw new AppError('Amount cannot be zero');
  if (!(reason || '').trim()) throw new AppError('A reason is required');
  const abs = Math.abs(delta);
  await tx(async (c) => {
    const w = await lockWallet(c, userId);
    if (delta < 0 && Number(w.available) < abs) throw new AppError('User does not have enough available balance', 400);
    await c.query('UPDATE wallets SET available = available + $2 WHERE user_id=$1', [userId, delta]);
    await addTx(c, { userId, type: delta > 0 ? 'admin_credit' : 'admin_debit', direction: delta > 0 ? 'credit' : 'debit', amount: abs, description: `Balance adjustment: ${reason}` });
    await audit.log(c, { adminTg, action: 'wallet_adjust', targetType: 'user', targetId: userId, details: { delta, reason } });
  });
  await notify.toUser(userId, { type: 'balance_adjusted', title: 'Your balance was updated', lines: [`${delta > 0 ? 'Credited' : 'Debited'}: ${money(abs)}`, `Note: ${reason}`] });
  return getWallet(userId);
}

// ---- payout methods (encrypted at rest, masked everywhere user-facing) ----
async function savePayoutMethod(userId, f) {
  const holder = v.text(f.holder_name);
  if (holder.length < 2 || holder.length > 80) throw new AppError('Enter the account holder name');
  let row;
  if (f.method === 'bank') {
    const acc = v.text(f.account_number).replace(/\s/g, '');
    const ifsc = v.text(f.ifsc).toUpperCase();
    const bank = v.text(f.bank_name);
    if (bank.length < 2) throw new AppError('Enter the bank name');
    if (!v.ACCOUNT_RE.test(acc)) throw new AppError('Account number must be 9-18 digits');
    if (!v.IFSC_RE.test(ifsc)) throw new AppError('Invalid IFSC code (example: SBIN0001234)');
    row = { method: 'bank', holder, bank_name: bank, ifsc, enc: encrypt(acc), mask: `${bank} ${maskAccount(acc)}`, fp: sha256('bank:' + acc + ifsc), col: 'account_number_enc' };
  } else if (f.method === 'upi') {
    const upi = v.text(f.upi_id).toLowerCase();
    if (!v.UPI_RE.test(upi)) throw new AppError('Invalid UPI ID (example: name@bank)');
    row = { method: 'upi', holder, bank_name: null, ifsc: null, enc: encrypt(upi), mask: `UPI ${maskUpi(upi)}`, fp: sha256('upi:' + upi), col: 'upi_id_enc' };
  } else throw new AppError('Choose Bank Account or UPI');
  const { rows } = await query(
    `INSERT INTO bank_accounts(user_id, method, holder_name, bank_name, ifsc, ${row.col}, mask, fingerprint)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (user_id, fingerprint) DO UPDATE SET holder_name=EXCLUDED.holder_name, active=true
     RETURNING id, method, holder_name, bank_name, mask`,
    [userId, row.method, row.holder, row.bank_name, row.ifsc, row.enc, row.mask, row.fp]);
  return rows[0];
}
async function listPayoutMethods(userId) {
  const { rows } = await query('SELECT id, method, holder_name, bank_name, mask FROM bank_accounts WHERE user_id=$1 AND active ORDER BY created_at DESC', [userId]);
  return rows;
}
async function deletePayoutMethod(userId, id) {
  await query('UPDATE bank_accounts SET active=false WHERE id=$1 AND user_id=$2', [id, userId]);
}

// ---- withdrawals ----
function feeFor(amount, st) {
  return r2(Number(st.withdrawal_fee_flat) + (amount * Number(st.withdrawal_fee_percent)) / 100);
}

async function requestWithdrawal({ userId, amount, payoutMethodId }) {
  const st = await settings.getAll();
  amount = v.money(amount);
  if (!amount) throw new AppError('Enter a valid amount');
  if (amount < Number(st.min_withdrawal)) throw new AppError(`Minimum withdrawal is ${money(st.min_withdrawal)}`);
  if (amount > Number(st.max_withdrawal)) throw new AppError(`Maximum withdrawal is ${money(st.max_withdrawal)}`);
  const fee = feeFor(amount, st);
  if (fee >= amount) throw new AppError('Amount is too small to cover the processing fee');
  const wd = await tx(async (c) => {
    const { rows: [u] } = await c.query('SELECT status FROM users WHERE id=$1', [userId]);
    if (!u || u.status !== 'active') throw new AppError('Your account cannot request withdrawals', 403);
    const { rows: [pm] } = await c.query('SELECT * FROM bank_accounts WHERE id=$1 AND user_id=$2 AND active', [payoutMethodId, userId]);
    if (!pm) throw new AppError('Choose a valid payout method');
    const w = await lockWallet(c, userId);
    if (Number(w.available) < amount) throw new AppError('Insufficient available balance', 400, 'INSUFFICIENT');
    const full = pm.method === 'bank'
      ? { method: 'bank', holder_name: pm.holder_name, bank_name: pm.bank_name, account_number: decrypt(pm.account_number_enc), ifsc: pm.ifsc }
      : { method: 'upi', holder_name: pm.holder_name, upi_id: decrypt(pm.upi_id_enc) };
    const { rows: [row] } = await c.query(
      `INSERT INTO withdrawals(user_id, amount, fee, net_amount, method, bank_account_id, details_enc, details_mask)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [userId, amount, fee, r2(amount - fee), pm.method, pm.id, encrypt(JSON.stringify(full)), pm.mask]);
    await c.query('UPDATE wallets SET available = available - $2, pending_withdrawal = pending_withdrawal + $2 WHERE user_id=$1', [userId, amount]);
    await addTx(c, { userId, type: 'withdrawal', direction: 'debit', amount, status: 'pending', description: `Withdrawal request to ${pm.mask}`, refType: 'withdrawal', refId: row.id, key: `wd:${row.id}` });
    return row;
  });
  await notify.admin('New withdrawal request', [`Amount: ${money(wd.amount)} (net ${money(wd.net_amount)})`, `Method: ${wd.details_mask}`, 'Open the admin panel to process it.']);
  return wd;
}

const WD_ALLOWED = { process: ['pending'], approve: ['pending', 'processing'], pay: ['approved', 'processing'], reject: ['pending', 'processing', 'approved'] };

async function adminWithdrawalAction(id, action, { reference, reason, adminTg }) {
  if (!WD_ALLOWED[action]) throw new AppError('Unknown action');
  if (action === 'pay' && v.text(reference).length < 3) throw new AppError('A payment reference is required');
  if (action === 'reject' && v.text(reason).length < 3) throw new AppError('A rejection reason is required');
  const wd = await tx(async (c) => {
    const { rows: [w] } = await c.query('SELECT * FROM withdrawals WHERE id=$1 FOR UPDATE', [id]);
    if (!w) throw new AppError('Withdrawal not found', 404);
    if (!WD_ALLOWED[action].includes(w.status)) throw new AppError(`Cannot ${action} a withdrawal that is ${w.status}`, 409, 'BAD_STATE');
    const amount = Number(w.amount);
    await lockWallet(c, w.user_id);
    let to = w.status;
    if (action === 'process') to = 'processing';
    if (action === 'approve') to = 'approved';
    if (action === 'pay') {
      to = 'paid';
      await c.query('UPDATE wallets SET pending_withdrawal = pending_withdrawal - $2, withdrawn = withdrawn + $2 WHERE user_id=$1', [w.user_id, amount]);
      await c.query("UPDATE transactions SET status='completed' WHERE idempotency_key=$1", [`wd:${w.id}`]);
    }
    if (action === 'reject') {
      to = 'rejected';
      await c.query('UPDATE wallets SET pending_withdrawal = pending_withdrawal - $2, available = available + $2 WHERE user_id=$1', [w.user_id, amount]);
      await c.query("UPDATE transactions SET status='reversed' WHERE idempotency_key=$1", [`wd:${w.id}`]);
      await addTx(c, { userId: w.user_id, type: 'withdrawal_refund', direction: 'credit', amount, description: 'Withdrawal rejected - amount returned', refType: 'withdrawal', refId: w.id, key: `wdr:${w.id}` });
    }
    const { rows: [u] } = await c.query(
      `UPDATE withdrawals SET status=$2, payment_reference=COALESCE($3,payment_reference), rejection_reason=COALESCE($4,rejection_reason),
        processed_by=$5, paid_at = CASE WHEN $2='paid' THEN now() ELSE paid_at END WHERE id=$1 RETURNING *`,
      [w.id, to, action === 'pay' ? v.text(reference) : null, action === 'reject' ? v.text(reason) : null, String(adminTg)]);
    await audit.log(c, { adminTg, action: `withdrawal_${action}`, targetType: 'withdrawal', targetId: w.id, details: { amount, reference, reason } });
    return u;
  });
  const msgs = {
    approve: ['Your withdrawal was approved', [`Amount: ${money(wd.net_amount)}`, 'Status: Approved', `Processing time: ${await settings.get('withdrawal_processing_time')}`]],
    process: ['Your withdrawal is being processed', [`Amount: ${money(wd.net_amount)}`, 'Status: Processing']],
    pay: ['Your payment has been sent', [`Amount: ${money(wd.net_amount)}`, 'Status: Paid', `Reference: ${wd.payment_reference}`]],
    reject: ['Your withdrawal was not approved', [`Amount: ${money(wd.amount)} has been returned to your balance.`, 'Status: Rejected', `Reason: ${wd.rejection_reason}`]],
  };
  await notify.toUser(wd.user_id, { type: `withdrawal_${action}`, title: msgs[action][0], lines: msgs[action][1] });
  return wd;
}

async function listWithdrawals(userId, { page = 1, pageSize = 10 } = {}) {
  const { rows } = await query('SELECT id, amount, fee, net_amount, method, details_mask, status, rejection_reason, payment_reference, created_at, paid_at FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [userId, pageSize, (page - 1) * pageSize]);
  return rows;
}

async function listTransactions(userId, { page = 1, pageSize = 10 } = {}) {
  const { rows } = await query('SELECT id, txn_number, type, direction, amount, status, description, created_at FROM transactions WHERE user_id=$1 ORDER BY created_at DESC, txn_number DESC LIMIT $2 OFFSET $3', [userId, pageSize, (page - 1) * pageSize]);
  const { rows: [{ count }] } = await query('SELECT count(*)::int FROM transactions WHERE user_id=$1', [userId]);
  return { items: rows.map((r) => ({ ...r, txn_code: 'TXN-' + r.txn_number })), total: count };
}

module.exports = { getWallet, holdEarning, releaseEarning, creditReferral, adminAdjust, savePayoutMethod, listPayoutMethods, deletePayoutMethod, requestWithdrawal, adminWithdrawalAction, listWithdrawals, listTransactions, feeFor, present };
