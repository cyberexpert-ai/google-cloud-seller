'use strict';
// Pure pricing logic: rules in, price + snapshot out. Same inputs (and same moment) => same price.

function ageInDays(serviceDate, now = new Date()) {
  if (!serviceDate) return null;
  const d = new Date(serviceDate);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((now.getTime() - d.getTime()) / 86400000);
}

const within = (from, until, now) => (!from || new Date(from) <= now) && (!until || new Date(until) >= now);

function describeRules(r) {
  const out = [];
  if (r.min_age_days > 0) out.push(`Minimum age: ${r.min_age_days} days`);
  if (r.max_age_days != null) out.push(`Maximum age: ${r.max_age_days} days`);
  if (Number(r.age_bonus) > 0) out.push(`Age bonus: +${Number(r.age_bonus)}`);
  if (r.eligibility_notes) out.push(r.eligibility_notes);
  return out;
}

/**
 * @param {Array} rules pricing rules
 * @param {string} categoryCode
 * @param {string|null} serviceDate ISO date or null
 * @returns {{eligible:boolean, price:number, reason?:string, snapshot?:object}}
 */
function computePrice(rules, categoryCode, serviceDate, now = new Date()) {
  const candidates = rules.filter((r) => r.active !== false && r.category_code === categoryCode && within(r.active_from, r.active_until, now));
  if (!candidates.length) return { eligible: false, price: 0, reason: 'Unknown, inactive or expired category' };
  const age = ageInDays(serviceDate, now);
  if (serviceDate && age === null) return { eligible: false, price: 0, reason: 'Invalid date' };
  if (age !== null && age < 0) return { eligible: false, price: 0, reason: 'Date is in the future' };
  const effAge = age === null ? 0 : age;
  const match = candidates
    .filter((r) => effAge >= r.min_age_days && (r.max_age_days == null || effAge <= r.max_age_days))
    .sort((a, b) => b.min_age_days - a.min_age_days)[0];
  if (!match) return { eligible: false, price: 0, reason: 'Does not meet eligibility age rules' };
  const promoActive = match.promo_price != null && within(match.promo_starts_at, match.promo_ends_at, now);
  const base = Number(match.base_price);
  const effectiveBase = promoActive ? Number(match.promo_price) : base;
  const bonus = age !== null && age > 0 && Number(match.age_bonus) > 0 ? Number(match.age_bonus) : 0;
  const price = Math.round((effectiveBase + bonus) * 100) / 100;
  return {
    eligible: true,
    price,
    snapshot: {
      rule_id: match.id, category_code: match.category_code, base_price: base,
      promo_applied: promoActive, effective_base: effectiveBase, age_bonus_applied: bonus,
      min_age_days: match.min_age_days, max_age_days: match.max_age_days, age_days: age,
      eligibility_rules: describeRules(match), computed_at: now.toISOString(),
    },
  };
}

module.exports = { computePrice, ageInDays };
