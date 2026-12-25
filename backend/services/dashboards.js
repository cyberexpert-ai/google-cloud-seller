'use strict';
// Aggregated data for the redesigned user and admin dashboards (one request each).
const db = require('../db');
const wallet = require('./wallet');
const n = (x) => Number(x || 0);

// last `days` days as [{day:'2026-12-01', value}] with zero filled gaps
async function series(sql, params, days) {
  const rows = (await db.query(sql, params)).rows; const map = new Map(rows.map((r) => [String(r.day).slice(0, 10), n(r.value)]));
  const out = []; const t = new Date(); t.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) { const d = new Date(t.getTime() - i * 86400000).toISOString().slice(0, 10); out.push({ day: d, value: map.get(d) || 0 }); }
  return out;
}

async function forUser(userId) {
  const w = await wallet.getWallet(userId);
  const L = (await db.query(`SELECT count(*)::int total, count(*) FILTER (WHERE status='pending')::int pending, count(*) FILTER (WHERE status='under_review')::int under_review, count(*) FILTER (WHERE status='approved')::int approved, count(*) FILTER (WHERE status='paid')::int paid, count(*) FILTER (WHERE status='rejected')::int rejected FROM listings WHERE user_id=$1`, [userId])).rows[0];
  const earnings = await series(`SELECT created_at::date AS day, SUM(amount) AS value FROM transactions WHERE user_id=$1 AND type IN ('listing_payment','referral_reward') AND created_at >= now() - interval '14 days' GROUP BY 1`, [userId], 14);
  const submitted = await series(`SELECT created_at::date AS day, count(*) AS value FROM listings WHERE user_id=$1 AND created_at >= now() - interval '14 days' GROUP BY 1`, [userId], 14);
  const recentListings = (await db.query(`SELECT listing_code, service_name, price, status, created_at FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5`, [userId])).rows;
  const payouts = (await db.query(`(SELECT withdrawal_code AS code, 'Bank / UPI' AS method, amount, status, created_at FROM withdrawals WHERE user_id=$1)
    UNION ALL (SELECT withdrawal_code, 'Gift card', total, status, created_at FROM gift_withdrawals WHERE user_id=$1) ORDER BY created_at DESC LIMIT 5`, [userId])).rows;
  const hasPayout = Number((await db.query('SELECT count(*) n FROM bank_accounts WHERE user_id=$1', [userId])).rows[0].n) > 0;
  const refs = (await db.query(`SELECT count(*)::int n FROM referrals WHERE referrer_id=$1`, [userId]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
  const unread = Number((await db.query('SELECT count(*) n FROM notifications WHERE user_id=$1 AND NOT read', [userId])).rows[0].n);
  const approvalRate = L.total ? Math.round(((L.approved + L.paid) / Math.max(1, L.total - L.pending - L.under_review)) * 100) : null;
  return { wallet: w, listings: L, earnings, submitted, recentListings, payouts, hasPayout, referrals: refs, unread, approvalRate, earned14: earnings.reduce((a, b) => a + b.value, 0) };
}

async function forAdmin() {
  const q = async (sql, p = []) => n((await db.query(sql, p)).rows[0].n);
  const kpi = {
    users: await q('SELECT count(*) n FROM users'), newUsers7: await q(`SELECT count(*) n FROM users WHERE created_at > now() - interval '7 days'`),
    listings: await q('SELECT count(*) n FROM listings'), pendingListings: await q(`SELECT count(*) n FROM listings WHERE status IN ('pending','under_review')`),
    pendingWithdrawals: await q(`SELECT count(*) n FROM withdrawals WHERE status IN ('pending','processing','approved')`),
    pendingGift: await q(`SELECT count(*) n FROM gift_withdrawals WHERE status IN ('pending','processing')`),
    openTickets: await q(`SELECT count(*) n FROM support_tickets WHERE status IN ('open','in_progress','waiting_user')`),
    paidOut: await q(`SELECT COALESCE(SUM(amount),0) n FROM withdrawals WHERE status='paid'`) + await q(`SELECT COALESCE(SUM(total),0) n FROM gift_withdrawals WHERE status='completed'`),
    earnings: await q(`SELECT COALESCE(SUM(amount),0) n FROM transactions WHERE type='listing_payment'`),
    liability: await q('SELECT COALESCE(SUM(available+hold),0) n FROM wallets'),
    providerErrors24: await q(`SELECT count(*) n FROM provider_transactions WHERE outcome<>'ok' AND created_at > now() - interval '24 hours'`),
    stuckGift: await q(`SELECT count(*) n FROM gift_withdrawals WHERE provider_state IN ('unknown','pending_provider','failed') AND status IN ('pending','processing')`),
  };
  const signups = await series(`SELECT created_at::date AS day, count(*) AS value FROM users WHERE created_at >= now() - interval '14 days' GROUP BY 1`, [], 14);
  const listings = await series(`SELECT created_at::date AS day, count(*) AS value FROM listings WHERE created_at >= now() - interval '14 days' GROUP BY 1`, [], 14);
  const paid = await series(`SELECT created_at::date AS day, SUM(amount) AS value FROM transactions WHERE type='listing_payment' AND created_at >= now() - interval '14 days' GROUP BY 1`, [], 14);
  const byStatus = (await db.query(`SELECT status, count(*)::int n FROM listings GROUP BY 1 ORDER BY 2 DESC`)).rows;
  const oldestListings = (await db.query(`SELECT listing_code, service_name, price, status, created_at FROM listings WHERE status IN ('pending','under_review') ORDER BY created_at LIMIT 5`)).rows;
  const oldestPayouts = (await db.query(`(SELECT withdrawal_code AS code, 'Bank / UPI' AS method, amount, status, created_at FROM withdrawals WHERE status IN ('pending','processing','approved'))
    UNION ALL (SELECT withdrawal_code, 'Gift card', total, status, created_at FROM gift_withdrawals WHERE status IN ('pending','processing')) ORDER BY created_at LIMIT 5`)).rows;
  const topSellers = (await db.query(`SELECT u.full_name, u.email, count(*)::int listings, COALESCE(SUM(l.price) FILTER (WHERE l.status IN ('approved','paid')),0) value FROM listings l JOIN users u ON u.id=l.user_id WHERE l.created_at > now() - interval '30 days' GROUP BY u.id ORDER BY value DESC, listings DESC LIMIT 5`)).rows;
  const recentErrors = (await db.query(`SELECT provider_kind, op, outcome, http_status, error, created_at FROM provider_transactions WHERE outcome<>'ok' ORDER BY created_at DESC LIMIT 5`)).rows;
  return { kpi, signups, listings, paid, byStatus, oldestListings, oldestPayouts, topSellers, recentErrors };
}
module.exports = { forUser, forAdmin };
