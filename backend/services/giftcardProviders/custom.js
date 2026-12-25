'use strict';
// Generic adapter driven by the admin-configured provider (Admin > Providers > Gift card supplier).
const providers = require('../providers');
module.exports = {
  async purchase({ sku, quantity, orderCode }) {
    const c = await providers.getConfig('giftcard');
    const j = await providers.callJson('giftcard', 'purchase', { sku, quantity, reference: orderCode });
    const codes = providers.mapped(c, j, 'codes', 'codes');
    const ref = providers.mapped(c, j, 'ref', 'reference');
    if (!Array.isArray(codes)) throw new Error('provider response has no codes array');
    return { codes: codes.map((x) => (typeof x === 'object' ? (x.code || x.pin || '') : String(x))), ref: ref ? String(ref) : null };
  },
};
