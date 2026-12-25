'use strict';
// Directory of gift card suppliers the owner wants to use. Only details that were read from the supplier's own public documentation are pre-filled
// ("partial"). For every other supplier the admin fills the fields from the documentation that the supplier gives after signup ("docs_needed").
// Nothing here is a guess about a private API; a preset never contains credentials.
const D = (id, name, website, note, extra = {}) => ({ id, name, website, status: 'docs_needed', note: note || 'Request API documentation and credentials from the provider, then fill the fields below and press Test connection.', ...extra });

const HUBBLE_BODY = '{"productId":"{{sku}}","referenceId":"{{reference}}","amount":"{{amount|number}}","denominationDetails":[{"denomination":"{{unit_value|number}}","quantity":"{{quantity|number}}"}]}';

const PRESETS = [
  D('zuelpay', 'ZuelPay', 'https://developer.zuelpay.com/', 'The public docs page describes Bill Pay, DMT and Payout APIs. A gift card API was not visible there, so ask ZuelPay whether they offer one.', { status: 'not_confirmed' }),
  D('giftpe', 'GiftPe', 'https://docs.giftpe.in/docs/introduction', 'From the public overview: HTTP Basic authentication with Key ID and Key Secret, POST /orders, GET /orders/{orderId}, GET /orders/by-reference/{referenceId}, vouchers (code and PIN) returned in the order response. The Environments and Orders pages (base URL, request body fields, response field names) were not readable, so copy them from the docs into Base URL, Request body template and Response fields.', {
    status: 'partial',
    config: { auth_type: 'basic', paths: { purchase: '/orders', status: '/orders/by-reference/{reference}' }, map: {}, status: { success: '', pending: '', failed: '' } },
    api_key_format: 'Key ID:Key Secret',
  }),
  D('giftport', 'GiftPort', 'https://www.giftport.in/'),
  D('xoxoday', 'Xoxoday Plum', 'https://developers.xoxoday.com/'),
  D('pinelabs', 'Pine Labs', 'https://www.pinelabs.com/', 'Enterprise partner access. Ask your Pine Labs account manager for the gift card / voucher API documentation.'),
  D('hubble', 'Hubble', 'https://www.myhubble.money/', 'From Hubble\'s public Orders page: POST /v1/partners/orders with Bearer authorization and an X-REQUEST-ID header; referenceId is the idempotency key (max 40 chars, never reusable); order status SUCCESS / PROCESSING / FAILED / CANCELLED / REVERSED (HTTP 201 even when the order fails, so the body status decides); vouchers[] with cardNumber and cardPin; PROCESSING is polled with GET /v1/partners/orders/by-reference/{referenceId}. Not on that page: the production base URL and how the Bearer token is issued (see Hubble\'s Authentication page). The Product ID goes in each gift card\'s Provider SKU. If you sell B2C, Hubble also wants customerDetails: add it to the body template as the docs describe.', {
    status: 'partial',
    config: {
      auth_type: 'bearer', paths: { purchase: '/v1/partners/orders', status: '/v1/partners/orders/by-reference/{reference}' }, body_template: HUBBLE_BODY,
      extra_headers: { 'X-REQUEST-ID': '{{request_id}}' },
      map: { status: 'status', codes: 'vouchers', code_field: 'cardNumber', pin_field: 'cardPin', ref: 'id' },
      status: { success: 'SUCCESS', pending: 'PROCESSING', failed: 'FAILED,CANCELLED,REVERSED' }, timeout_ms: 20000,
    },
  }),
  D('gyftr', 'GyFTR', 'https://www.gyftr.com/'),
  D('budgetree', 'Budgetree', 'https://www.budgetree.in/gift-card-api'),
  D('dtinnovative', 'DT Innovative Group', 'https://www.dtinnovativegroup.com/gift-voucher-portal.html'),
  D('inditab', 'Inditab', 'https://inditab.com/gift-card-plug-n-play/'),
  D('giftm', 'GiftM', 'https://www.giftm.in/'),
  D('reloadly', 'Reloadly', 'https://docs.reloadly.com/gift-cards/', 'Uses OAuth. Choose authentication "OAuth client credentials", store the key as client_id:client_secret, and copy the token URL, audience, order path and response fields from the Reloadly documentation (the docs site did not load for automatic reading).'),
  D('zendit', 'Zendit', 'https://zendit.io/digital-gift-cards-api/'),
  D('giftbit', 'Giftbit', 'https://www.giftbit.com/gift-card-api'),
  D('tillo', 'Tillo', 'https://www.tillo.com/gift-card-api'),
  D('tremendous', 'Tremendous', 'https://developers.tremendous.com/docs/introduction', 'Public docs: API key authentication, a free sandbox, client libraries. The order and reward endpoints are on the Quickstart / Sending rewards pages. Rewards are usually delivered as links, so check that the response contains a code before using it here.'),
  D('runa', 'Runa', 'https://runa.io/gift-card-api'),
  D('prezzee', 'Prezzee', 'https://prezzee.com/business/'),
  D('tango', 'Tango', 'https://www.tangocard.com/'),
  D('giftronaut', 'Giftronaut', 'https://www.giftronaut.com/'),
  D('blackhawk', 'Blackhawk Network', 'https://blackhawknetwork.com/', 'Enterprise partner access. Documentation is shared after onboarding.'),
  D('giftogram', 'Giftogram', 'https://giftogram.com/gift-card-api'),
  D('egifter', 'eGifter Rewards', 'https://egifterrewards.com/gift-card-api/'),
  D('onme', 'On Me', 'https://business.onme.com/docs/overview'),
  D('edenred', 'Edenred', 'https://paytech.edenred.com/developers'),
];
module.exports = { PRESETS };
