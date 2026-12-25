# FINZO CLOUD update 1.5 (apply on top of 1.4)
New migration 006_provider_async.sql runs automatically at start. No new required environment variables.

## Gift card providers
- Admin > Finance > Gift Card Providers: add as many providers as you want, all enabled at the same time. Each gift card (Finance > Gift Card Withdrawals > products table) points to ONE provider. When a user withdraws a card, exactly one API call is made to that provider for that order; no fan-out, no second provider is tried.
- Provider directory with your 25 suppliers (website links). Presets are filled ONLY from what their public documentation shows: Hubble and GiftPe (partly). Everything else: take the details from the documentation the provider gives you after signup.
- Adapter additions: request body template, extra headers, OAuth client credentials, status mapping (success / processing / failed values), polling for orders that finish later (every 2 minutes in the background, or the "Check status" button), a new reference after a terminal provider failure, Test connection and call log.
- Safety: an order the provider accepted but has not finished cannot be refunded or completed by hand without an explicit forced confirmation.

## Interface
- Accordion sidebar (user and admin): click a group to open its options; opening one closes the others; the group with the current page opens automatically.
- Landing split into separate pages: Home, How it works, Pricing, Features, Telegram bots, Security, FAQ, Contact. Header: logo left, How it works / Pricing / Features in the middle (+ More menu), Login and Register on the right (also on mobile).
- New user dashboard (balance card, KPIs, 14-day earnings chart, listing status chart, quick actions, getting-started checklist, recent listings and withdrawals, statement download).
- New admin dashboard (KPIs, alerts for provider errors, 14-day charts, oldest waiting listings and payouts, top sellers, provider problems, global search).
- Admin dark mode, user statement CSV (/api/statement.csv).

## Tests run
node scripts/check-syntax.js; node --test tests/*.test.js (site, providers incl. OAuth and templates); giftwd.db.test.js against real PostgreSQL (19 tests). Browser checks with mocked API: all 8 pages desktop and mobile, dashboards, accordion.
Not tested: any real provider, Firebase, Telegram, a real server on Render.

## Delete this old file from the repository
frontend/public/landing.html (replaced by frontend/pages/*.html). It is harmless if left, but stale.
