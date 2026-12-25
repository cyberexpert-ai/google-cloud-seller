'use strict';
// Gift cards bought with wallet balance. GST is added on top of the card price (rate set in the admin panel).
// Money moves in ONE transaction with the wallet row locked; the provider call happens after commit and a failure refunds.
const db = require('../db');
const wallet = require('./wallet');
const features = require('./features');
const ids = require('./ids');
const { encrypt, decrypt } = require('./crypto');
const { notify } = require('./notify');
const { AppError } = wallet;

const providers = require('./providers');
const providerName = () => (process.env.GIFTCARD_PROVIDER || 'manual').toLowerCase();
/** Env provider wins; otherwise the supplier configured in the admin panel; otherwise manual delivery. */
async function resolveProvider() {
  const env = providerName();
  if (env !== 'manual') return env;
  return (await providers.isEnabled('giftcard')) ? 'custom' : 'manual';
}
const providerFeePercent = async () => Math.max(0, Number(await db.getSetting('giftcard_provider_fee_percent', 0)) || 0);
function loadProvider(name) {
  if (name === 'manual') return null;
  if (!/^[a-z0-9_-]+$/.test(name)) throw new AppError('Invalid gift card provider name', 500);
  try { return require(`./giftcardProviders/${name}`); } catch { throw new AppError(`Gift card provider "${name}" is not installed`, 500); }
}

async function catalog(userId) {
  const cards = (await db.query(`SELECT id,brand,name,description,price,image_path,stock,max_per_order FROM gift_cards WHERE active ORDER BY sort_order, brand, price`)).rows;
  const gst = await features.gstSettings();
  const pfee = await providerFeePercent();
  const bal = userId ? Number((await db.query('SELECT available FROM wallets WHERE user_id=$1', [userId])).rows[0]?.available || 0) : 0;
  return {
    gst_percent: gst.onGiftCard ? gst.percent : 0, provider_fee_percent: pfee, balance: bal,
    cards: cards.map((c) => {
      const unitTotal = Number(c.price) + features.gstOf(c.price, pfee) + (gst.onGiftCard ? features.gstOf(c.price + features.gstOf(c.price, pfee), gst.percent) : 0);
      const byBalance = Math.floor(bal / unitTotal);
      const max = Math.max(0, Math.min(byBalance, c.max_per_order, c.stock == null ? Infinity : c.stock));
      return { id: c.id, brand: c.brand, name: c.name, description: c.description, price: Number(c.price), image_url: c.image_path ? `/media/${c.image_path}` : null, in_stock: c.stock == null || c.stock > 0, unit_total: features.round2(unitTotal), max_quantity: max };
    }),
  };
}

async function quote(cardId, quantity) {
  const card = (await db.query('SELECT * FROM gift_cards WHERE id=$1 AND active', [cardId])).rows[0];
  if (!card) throw new AppError('Gift card not found', 404);
  const q = Number(quantity);
  if (!Number.isInteger(q) || q < 1) throw new AppError('Quantity must be a whole number of at least 1');
  if (q > card.max_per_order) throw new AppError(`You can buy at most ${card.max_per_order} at a time`);
  const gst = await features.gstSettings();
  const subtotal = features.round2(Number(card.price) * q);
  const pct = await providerFeePercent();
  const providerFee = features.gstOf(subtotal, pct); // provider fee is charged on the card price; GST applies to price + provider fee
  const gstAmount = gst.onGiftCard ? features.gstOf(subtotal + providerFee, gst.percent) : 0;
  return { card, quantity: q, unit_price: Number(card.price), subtotal, provider_fee_percent: pct, provider_fee: providerFee, gst_percent: gst.onGiftCard ? gst.percent : 0, gst_amount: gstAmount, total: features.round2(subtotal + providerFee + gstAmount) };
}

async function purchase(userId, cardId, quantity, idempotencyKey) {
  if (!(await features.isEnabled('giftcards'))) throw new AppError('Gift cards are currently disabled');
  const qt = await quote(cardId, quantity);
  const order = await db.tx(async (c) => {
    if (idempotencyKey) {
      const dup = (await c.query('SELECT * FROM gift_card_orders WHERE idempotency_key=$1 AND user_id=$2', [idempotencyKey, userId])).rows[0];
      if (dup) return { ...dup, duplicate: true };
    }
    const w = await wallet.lockWallet(c, userId);
    if (Number(w.available) < qt.total) throw new AppError('Insufficient available balance');
    const st = await c.query('UPDATE gift_cards SET stock = CASE WHEN stock IS NULL THEN NULL ELSE stock-$2 END, updated_at=now() WHERE id=$1 AND active AND (stock IS NULL OR stock>=$2) RETURNING id', [qt.card.id, qt.quantity]);
    if (!st.rowCount) throw new AppError('Not enough stock');
    const code = ids.giftOrderId();
    const row = (await c.query(
      `INSERT INTO gift_card_orders(order_code,user_id,gift_card_id,card_name,quantity,unit_price,subtotal,gst_percent,gst_amount,total,provider,idempotency_key,provider_fee)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [code, userId, qt.card.id, `${qt.card.brand} ${qt.card.name}`, qt.quantity, qt.unit_price, qt.subtotal, qt.gst_percent, qt.gst_amount, qt.total, await resolveProvider(), idempotencyKey || null, qt.provider_fee])).rows[0];
    await c.query('UPDATE wallets SET available=available-$2, updated_at=now() WHERE user_id=$1', [userId, qt.total]);
    await wallet.recordTxn(c, { userId, type: 'giftcard_purchase', amount: qt.total, reference: code, idempotencyKey: `gc:${row.id}` });
    await notify(userId, 'giftcard_order', 'Gift card order placed', `${row.card_name} x${row.quantity} (${code}) - total ${qt.total} including provider fee ${qt.provider_fee} and GST ${qt.gst_amount}.`, { dedupeKey: `gc-new:${row.id}`, q: c });
    return row;
  });
  if (order.duplicate) return publicOrder(order, false);
  return fulfilAutomatically(order);
}

async function fulfilAutomatically(order) {
  const p = loadProvider(order.provider);
  if (!p) return publicOrder(order, false); // manual: admin fulfils
  try {
    const sku = (await db.query('SELECT provider_sku FROM gift_cards WHERE id=$1', [order.gift_card_id])).rows[0]?.provider_sku;
    const r = await p.purchase({ sku, quantity: order.quantity, orderCode: order.order_code });
    if (!r || !Array.isArray(r.codes) || r.codes.length !== order.quantity) throw new Error('provider returned an unexpected number of codes');
    return publicOrder(await markFulfilled(order.id, r.codes, r.ref), true);
  } catch (e) {
    await db.query(`UPDATE gift_card_orders SET status='failed', error=$2 WHERE id=$1 AND status='pending'`, [order.id, String(e.message).slice(0, 500)]);
    await refund(order.id, null, 'provider error');
    throw new AppError('The gift card could not be delivered. Your balance was refunded.', 502);
  }
}

async function markFulfilled(orderId, codes, ref = null) {
  const clean = codes.map((c) => String(c).trim()).filter(Boolean);
  const cur = (await db.query(`SELECT quantity FROM gift_card_orders WHERE id=$1 AND status='pending'`, [orderId])).rows[0];
  if (!cur) throw new AppError('Order is not waiting for fulfilment', 409);
  if (clean.length !== cur.quantity) throw new AppError(`Expected ${cur.quantity} code(s), got ${clean.length}`);
  const o = (await db.query(`UPDATE gift_card_orders SET status='fulfilled', codes_encrypted=$2, provider_ref=$3, fulfilled_at=now(), error=NULL WHERE id=$1 AND status='pending' RETURNING *`, [orderId, encrypt({ codes: clean }), ref])).rows[0];
  if (!o) throw new AppError('Order is not waiting for fulfilment', 409);
  await notify(o.user_id, 'giftcard_ready', 'Your gift card is ready', `${o.card_name} x${o.quantity} (${o.order_code}) is ready. Open Gift Cards to view your code(s).`, { dedupeKey: `gc-ready:${o.id}` });
  return o;
}

async function refund(orderId, adminId, reason) {
  return db.tx(async (c) => {
    const o = (await c.query('SELECT * FROM gift_card_orders WHERE id=$1 FOR UPDATE', [orderId])).rows[0];
    if (!o) throw new AppError('Order not found', 404);
    if (o.status === 'refunded') throw new AppError('Already refunded', 409);
    if (o.status === 'fulfilled') throw new AppError('A fulfilled order cannot be refunded', 409);
    await wallet.lockWallet(c, o.user_id);
    await c.query('UPDATE wallets SET available=available+$2, updated_at=now() WHERE user_id=$1', [o.user_id, o.total]);
    await wallet.recordTxn(c, { userId: o.user_id, type: 'giftcard_refund', amount: o.total, reference: `${o.order_code}: ${reason || 'refund'}`, idempotencyKey: `gcref:${o.id}` });
    await c.query('UPDATE gift_cards SET stock = CASE WHEN stock IS NULL THEN NULL ELSE stock+$2 END WHERE id=$1', [o.gift_card_id, o.quantity]);
    await c.query(`UPDATE gift_card_orders SET status='refunded', error=COALESCE($2,error) WHERE id=$1`, [o.id, reason || null]);
    await notify(o.user_id, 'giftcard_refund', 'Gift card order refunded', `${o.order_code} was refunded (${o.total}).${reason ? ` Reason: ${reason}` : ''}`, { dedupeKey: `gc-ref:${o.id}`, q: c });
    return true;
  });
}

function publicOrder(o, withCodes) {
  const out = { order_code: o.order_code, card_name: o.card_name, quantity: o.quantity, unit_price: Number(o.unit_price), subtotal: Number(o.subtotal), provider_fee: Number(o.provider_fee || 0), gst_percent: Number(o.gst_percent), gst_amount: Number(o.gst_amount), total: Number(o.total), status: o.status, created_at: o.created_at, fulfilled_at: o.fulfilled_at };
  if (withCodes && o.status === 'fulfilled' && o.codes_encrypted) out.codes = decrypt(o.codes_encrypted).codes;
  return out;
}
async function listOrders(userId) {
  return (await db.query('SELECT * FROM gift_card_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [userId])).rows.map((o) => publicOrder(o, true));
}

module.exports = { catalog, quote, purchase, markFulfilled, refund, listOrders, publicOrder, providerName };
