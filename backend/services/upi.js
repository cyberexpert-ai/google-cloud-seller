'use strict';
// UPI ID checks. Format and handle checks are local. Resolving the account holder name needs a provider (admin > Providers > UPI verify);
// without one the name cannot be shown and the result says so instead of pretending.
const providers = require('./providers');
const VPA_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z][a-zA-Z0-9]{2,31}$/;
const KNOWN_HANDLES = new Set(['okaxis', 'oksbi', 'okhdfcbank', 'okicici', 'ybl', 'ibl', 'axl', 'paytm', 'apl', 'upi', 'sbi', 'hdfcbank', 'icici', 'axisbank', 'pnb', 'boi', 'cnrb', 'unionbank', 'kotak', 'yesbank', 'idfcbank', 'indus', 'federal', 'rbl', 'aubank', 'fbl', 'freecharge', 'jupiteraxis', 'fam', 'slc', 'ptyes', 'ptaxis', 'pthdfc', 'ptsbi']);

function normalize(v) { return String(v || '').trim().toLowerCase(); }
function checkFormat(v) {
  const vpa = normalize(v);
  if (!VPA_RE.test(vpa)) return { ok: false, vpa, reason: 'UPI ID format is not valid. Example: name@okaxis' };
  const handle = vpa.split('@')[1];
  return { ok: true, vpa, handle, known_handle: KNOWN_HANDLES.has(handle) };
}
async function verify(v) {
  const f = checkFormat(v);
  if (!f.ok) return { valid: false, checked: false, name: null, reason: f.reason };
  if (!(await providers.isEnabled('upi_verify'))) return { valid: true, checked: false, name: null, known_handle: f.known_handle, reason: 'Format is valid. Name lookup is not enabled.' };
  try {
    const c = await providers.getConfig('upi_verify');
    const j = await providers.callJson('upi_verify', 'verify', { vpa: f.vpa });
    const validRaw = providers.mapped(c, j, 'valid', 'valid');
    const name = providers.mapped(c, j, 'name', 'name');
    const valid = validRaw === undefined ? Boolean(name) : [true, 'true', 1, '1', 'valid', 'success', 'SUCCESS'].includes(validRaw);
    return { valid, checked: true, name: valid && name ? String(name).slice(0, 80) : null, known_handle: f.known_handle, reason: valid ? '' : 'This UPI ID was not found' };
  } catch (e) {
    return { valid: true, checked: false, name: null, known_handle: f.known_handle, reason: 'Name lookup is unavailable right now', lookup_error: true };
  }
}
module.exports = { checkFormat, verify, normalize, VPA_RE };
