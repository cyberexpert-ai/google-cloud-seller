# FINZO CLOUD update 1.4 (apply on top of 1.3)
New migration 005_giftcard_withdrawal.sql runs automatically at start (npm start -> scripts/migrate.js). No new required environment variables.

## What changed
- Gift card is a third withdrawal method (Bank, UPI, Gift Card). Menu: Finance > Gift Card Withdrawal. User picks brand, denomination, quantity; the card value + processing fee is reserved from the available balance (available -> hold). Statuses: Pending, Processing, Completed, Rejected, Refunded.
- Reject/Refund returns the reserved balance exactly once (guarded by status + row lock + unique transaction key) and restores stock.
- Completed only after (a) the admin typed the code/PIN (manual) or (b) a provider returned a valid response (automatic). Codes/PINs are encrypted (AES-256-GCM), shown only to the owning logged-in user (Cache-Control: no-store), never to the admin list, never in logs or the audit log.
- Admin: Finance > Gift Card Withdrawals (enable, min, max, mode, flat+percent fee, which gift cards are withdrawable, provider per gift card, request list with actions) and Finance > Gift Card Providers (many providers: URL, auth method, endpoint, response mapping, timeout, retries, Test connection, call log). Test connection buttons also on the existing Payout / UPI name check provider page.
- Provider adapter: auth = custom header, Bearer, Basic, query parameter, none; timeout; retries only when "provider ignores duplicate references" is ticked; reference = withdrawal Order ID (idempotency); responses validated (JSON, success field, exact number of codes); a timeout leaves the request in Processing/unknown (never auto-completed, never auto-refunded) so admin checks with the provider first.
- IFSC lookup (https://ifsc.razorpay.com/{IFSC}): bank, branch, address, city, district, state, MICR, "Check IFSC" button on the payout form with loading/invalid/unavailable/timeout messages. If the directory is unreachable nothing is invented; saving still works with format check only. IFSC_LOOKUP=off disables it.
- Removed the "Sell with a screenshot. Get an instant price..." strip from the landing header.
- Cookie "Got it" fixed. Root cause: the notice had the `hidden` attribute but its CSS set `display:flex`, so it was always visible and could not be hidden. Replaced by one shared script (js/cookie-consent.js, key finzo_cookie_consent) used on landing, app, legal and blog pages; works if storage is blocked.
- Tests: tests/providers.test.js (12), tests/giftwd.db.test.js (15, needs a real throwaway database, GIFTWD_DB_TEST=1).

## Needs from you (cannot be invented)
Real gift card / payout / UPI-name providers need their own documentation and credentials. Enter them in the admin pages above, then use Test connection and a small real order.
