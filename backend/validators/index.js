// Anything that looks like a credential/secret is rejected. The platform never wants these.
const SECRET_RE = /(pass(word|wd|code)\b|\botp\b|one[- ]time (code|pass)|\b2fa\b|two[- ]factor|recovery code|backup code|private[_ -]?key|secret[_ -]?key|api[_ -]?key|client[_ -]?secret|-----BEGIN|AIza[0-9A-Za-z_\-]{30,}|"type"\s*:\s*"service_account")/i;

const containsSecret = (...texts) => texts.some((t) => t && SECRET_RE.test(String(t)));
const text = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();

// Accepts YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY. Returns a UTC Date or null.
function parseDate(input) {
  const s = text(input);
  let y, m, d;
  let r = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (r) [, y, m, d] = r;
  else if ((r = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/))) [, d, m, y] = r;
  else return null;
  const date = new Date(Date.UTC(+y, +m - 1, +d));
  if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return null;
  return date;
}

function ageInDays(date, now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((today - date.getTime()) / 86400000);
}

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_RE = /^[a-zA-Z0-9._\-]{2,64}@[a-zA-Z]{2,32}$/;
const ACCOUNT_RE = /^\d{9,18}$/;

function money(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

function pageParams(q, def = 10) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, parseInt(q.pageSize, 10) || def));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s) => UUID_RE.test(String(s));

module.exports = { containsSecret, text, parseDate, ageInDays, IFSC_RE, UPI_RE, ACCOUNT_RE, money, pageParams, isUuid };
