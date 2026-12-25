# Release 1.6

New environment variables: none. Migration 007 runs automatically at start.

- Admin: a "Save changes" bar appears at the bottom whenever a settings form has unsaved edits.
- Gift card store: Admin > Finance > Gift Card Store (brands, global and per-brand values, fulfilment provider). Users get a brand grid, card pictures, quantity and a fee breakdown.
- Pictures: `gift-card-images/<folder>/<FOLDER>-<value>.png` in the repo root (see gift-card-images/README.md).
- Landing: active members counter removed. 20 guide topics with 2,080 sections at /explore and /explore/<topic>.
- Legal: each policy has its own page, /legal has search, and every policy has previous/next links.
- SEO: 10 built-in templates plus custom templates (Super Admin), preview before publishing, FAQ structured data.
- Tests: tests/store.test.js, tests/store.db.test.js (STORE_DB_TEST=1).
