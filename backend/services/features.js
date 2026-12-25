'use strict';
// Feature flags (website sections AND bot commands share the same keys) and GST maths.
const db = require('../db');

const FEATURE_DEFAULTS = {
  sell: true, bulk: true, mylistings: true, balance: true, payout: true, withdrawals: true, giftcards: true,
  referrals: true, notifications: true, support: true, livechat: true, tutorials: true, profile: true, settings: true, website: true, giveaways: true, leaderboard: true,
};
const FEATURE_LABELS = {
  sell: 'Sell services', bulk: 'Bulk submission', mylistings: 'My listings / services', balance: 'Balance / wallet', payout: 'Payout accounts',
  withdrawals: 'Withdrawals', giftcards: 'Gift cards', referrals: 'Referrals', notifications: 'Notifications', support: 'Support tickets',
  livechat: 'Live chat', tutorials: 'Tutorials', profile: 'Profile', settings: 'Settings', website: 'Open website button', giveaways: 'Giveaways and prizes', leaderboard: 'Leaderboard',
};

async function getFeatures() {
  const saved = await db.getSetting('features', {});
  return { ...FEATURE_DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
}
async function isEnabled(key) { return (await getFeatures())[key] !== false; }

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
/** GST is a percentage taken from the amount (withdrawals) or added on top (gift cards); both use the same rounding. */
function gstOf(amount, percent) {
  const p = Number(percent);
  if (!(p > 0) || !(Number(amount) > 0)) return 0;
  return round2((Number(amount) * p) / 100);
}
async function gstSettings() {
  return {
    percent: Number(await db.getSetting('gst_percent', 0)) || 0,
    onWithdrawal: (await db.getSetting('gst_on_withdrawal', true)) !== false,
    onGiftCard: (await db.getSetting('gst_on_giftcard', true)) !== false,
  };
}

/** Withdrawal charges: platform fee (flat + %), RBI / payment-network fee (flat + %, bank and UPI only) and GST (on the amount). */
async function feeConfig() {
  const n = async (k) => Math.max(0, Number(await db.getSetting(k, 0)) || 0);
  return { platform_fee_flat: await n('withdrawal_fee'), platform_fee_percent: await n('platform_fee_percent'), rbi_fee_flat: await n('rbi_fee_flat'), rbi_fee_percent: await n('rbi_fee_percent'), giftcard_provider_fee_percent: await n('giftcard_provider_fee_percent') };
}
function withdrawalCharges(amount, cfg, gstPercent) {
  const platform = round2(cfg.platform_fee_flat + gstOf(amount, cfg.platform_fee_percent));
  const rbi = round2(cfg.rbi_fee_flat + gstOf(amount, cfg.rbi_fee_percent));
  const gst = gstOf(amount, gstPercent);
  return { platform, rbi, gst, fee: round2(platform + rbi), net: round2(amount - platform - rbi - gst) };
}

module.exports = { feeConfig, withdrawalCharges, FEATURE_DEFAULTS, FEATURE_LABELS, getFeatures, isEnabled, gstOf, gstSettings, round2 };
