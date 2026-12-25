'use strict';
// Public identifiers: random, mixed-case letters + digits (never sequential, never guessable).
const crypto = require('crypto');
const LOWER = 'abcdefghijklmnopqrstuvwxyz'; const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; const DIGITS = '0123456789';
const ALL = LOWER + UPPER + DIGITS;

/** n characters, guaranteed to contain at least one lowercase letter, one uppercase letter and one digit. */
function mixedId(n) {
  if (n < 3) throw new Error('id length must be >= 3');
  const pick = (set) => set[crypto.randomInt(set.length)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS)];
  while (chars.length < n) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}
const ticketId = () => mixedId(10);
const orderId = () => mixedId(16);
const giftOrderId = () => 'GC' + mixedId(10);

module.exports = { mixedId, ticketId, orderId, giftOrderId };
