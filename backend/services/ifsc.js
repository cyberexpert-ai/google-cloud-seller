'use strict';
// IFSC directory lookup via the public Razorpay IFSC API (https://ifsc.razorpay.com/{IFSC}).
// Never returns made-up bank details: if the directory cannot be reached the result says so.
const FORMAT = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const normalize = (v) => String(v || '').trim().toUpperCase();
const isFormatValid = (v) => FORMAT.test(normalize(v));
const BASE = () => process.env.IFSC_API_BASE || 'https://ifsc.razorpay.com';

/** Returns {status: 'ok'|'invalid'|'unavailable'|'skipped', ...details, message}. */
async function lookup(ifsc, { timeoutMs = 4000 } = {}) {
  const code = normalize(ifsc);
  if (!isFormatValid(code)) return { status: 'invalid', ifsc: code, message: 'Invalid IFSC format. It has 11 characters: 4 letters, 0, then 6 letters or digits.' };
  if (process.env.IFSC_LOOKUP === 'off' || typeof fetch !== 'function') return { status: 'skipped', ifsc: code, message: 'IFSC lookup is switched off' };
  try {
    const res = await fetch(`${BASE()}/${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
    if (res.status === 404) return { status: 'invalid', ifsc: code, message: 'IFSC code not found' };
    if (!res.ok) return { status: 'unavailable', ifsc: code, message: 'The IFSC service is not available right now' };
    const j = await res.json();
    if (!j || typeof j !== 'object' || !j.BANK) return { status: 'unavailable', ifsc: code, message: 'The IFSC service returned an unexpected answer' };
    return { status: 'ok', ifsc: String(j.IFSC || code), bank: j.BANK || null, branch: j.BRANCH || null, address: j.ADDRESS || null, city: j.CITY || null, district: j.DISTRICT || null, state: j.STATE || null, micr: j.MICR || null };
  } catch (e) {
    const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { status: 'unavailable', ifsc: code, message: timeout ? 'The IFSC service timed out' : 'The IFSC service could not be reached' };
  }
}
module.exports = { lookup, normalize, isFormatValid };
