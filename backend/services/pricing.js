const { query } = require('../db');
const { r2 } = require('./util');

function pick(rules, category, age) {
  return rules
    .filter((r) => r.active !== false && String(r.category).toLowerCase() === String(category).toLowerCase() && age >= r.min_age_days && age <= r.max_age_days)
    .sort((a, b) => b.min_age_days - a.min_age_days)[0];
}
const amountFor = (rule) => Math.max(0, r2(Number(rule.base_price) * (1 - Number(rule.reduction_percent) / 100) + Number(rule.bonus)));

async function calculate(category, age) {
  const { rows } = await query('SELECT * FROM pricing_rules WHERE active');
  const rule = pick(rows, category, age);
  if (!rule) return { amount: 0, rule_id: null, configured: false };
  const amount = amountFor(rule);
  return { amount, rule_id: rule.id, configured: amount > 0 };
}
async function categories() {
  const { rows } = await query('SELECT DISTINCT category FROM pricing_rules WHERE active ORDER BY category');
  return rows.map((r) => r.category);
}
module.exports = { pick, amountFor, calculate, categories };
