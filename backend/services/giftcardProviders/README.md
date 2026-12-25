# Gift card providers

`GIFTCARD_PROVIDER=manual` (default): the order is paid from the user's wallet and an admin pastes the codes in the admin panel
(Gift Cards -> Orders -> Fulfil). Nothing is faked and no external service is called.

To automate delivery with a real gift-card API (Xoxoday Plum, Pine Labs / Qwikcilver, Zaggle, etc.) you need a business account with
that provider, their API documentation and API credentials. Then add a file here named after the provider, e.g. `plum.js`:

```js
module.exports = {
  async purchase({ sku, quantity, orderCode }) {
    // call the provider's API with credentials from environment variables
    return { codes: ['...'], ref: 'provider-order-id' };   // throw an Error if the provider rejects the order
  },
};
```

and set `GIFTCARD_PROVIDER=plum`. `services/giftcards.js` loads it, stores the codes encrypted (AES-256-GCM) and refunds the wallet
automatically if the provider throws.
