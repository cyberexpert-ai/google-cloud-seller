'use strict';
// Bulk parsing/validation for CSV and structured text. No account passwords/keys are accepted or stored.
const crypto = require('crypto');
const { computePrice } = require('./pricing');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[\p{L}][\p{L}\p{M}\s.'-]{0,59}$/u;
const COLUMNS = ['category_code', 'email', 'first_name', 'surname', 'service_date', 'description'];
const TEMPLATE = `${COLUMNS.join(',')}\ncloud_edu,you@example.com,Jane,Doe,2025-01-15,Short description\n`;

function parseCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// CSV or pipe-separated text. Columns: category_code, email, first_name, surname, service_date (optional), description (optional)
function parseRows(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = lines[0].includes('|') && !lines[0].includes(',') ? '|' : ',';
  const split = (l) => (delim === '|' ? l.split('|').map((s) => s.trim()) : parseCsvLine(l));
  const start = /category/i.test(lines[0]) ? 1 : 0;
  return lines.slice(start).map((l, i) => {
    const [category_code, email, first_name, surname, service_date, description] = split(l);
    return { row: i + start + 1, category_code, email, first_name, surname, service_date: service_date || null, description: description || '' };
  });
}

// Duplicate key: one active listing per category + email.
function fingerprint(r) {
  return crypto.createHash('sha256').update(`${String(r.category_code || '').toLowerCase()}|${String(r.email || '').trim().toLowerCase()}`).digest('hex');
}

function validateIdentity({ email, first_name, surname }) {
  const errors = [];
  if (!EMAIL_RE.test(String(email || '').trim())) errors.push('invalid email');
  if (!NAME_RE.test(String(first_name || '').trim())) errors.push('invalid first name');
  if (!NAME_RE.test(String(surname || '').trim())) errors.push('invalid surname');
  return errors;
}

function validateRows(rows, rules, existingFingerprints = new Set(), now = new Date()) {
  const seen = new Set(); const valid = []; const invalid = [];
  for (const r of rows) {
    const errors = [];
    if (!r.category_code) errors.push('category_code missing');
    errors.push(...validateIdentity(r));
    if (r.service_date && !/^\d{4}-\d{2}-\d{2}$/.test(r.service_date)) errors.push('date must be YYYY-MM-DD');
    let price = null;
    if (!errors.length) {
      const p = computePrice(rules, r.category_code, r.service_date, now);
      if (!p.eligible) errors.push(p.reason); else price = p;
    }
    const fp = fingerprint(r);
    if (!errors.length && (seen.has(fp) || existingFingerprints.has(fp))) errors.push('duplicate');
    if (errors.length) invalid.push({ ...r, errors });
    else { seen.add(fp); valid.push({ ...r, email: r.email.trim().toLowerCase(), fingerprint: fp, price: price.price, snapshot: price.snapshot }); }
  }
  return { valid, invalid, summary: { total: rows.length, valid: valid.length, invalid: invalid.length } };
}

function errorReportCsv(invalid) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['row,category_code,email,first_name,surname,errors', ...invalid.map((r) => [r.row, r.category_code, r.email, r.first_name, r.surname, r.errors.join('; ')].map(esc).join(','))].join('\n');
}

module.exports = { parseRows, validateRows, validateIdentity, fingerprint, parseCsvLine, errorReportCsv, TEMPLATE, COLUMNS, EMAIL_RE, NAME_RE };
