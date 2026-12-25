# Update 1.2 (delta package, apply on top of 1.1)

Copy every file in this ZIP into the repository root keeping the folder structure, commit, and redeploy.
No new environment variables are needed in this release. Migration `003_growth.sql` runs automatically on deploy.

## What is new
- Fix: "CSRF check failed" on email login, registration and Google sign-in.
- Fees: platform fee (flat and percent), RBI fee (flat and percent, bank and UPI), GST, and a gift card provider fee. All set in Admin > Branding, GST and Switches.
- UPI ID check (format and handle). The account holder name is shown only when a UPI lookup provider is configured (Admin > API Providers).
- API Providers page: gift card supplier, automatic payout and UPI name lookup. Enter the provider base URL, paths and key from the provider's documentation. The key is stored encrypted.
- Giveaways (daily, weekly, monthly, custom; sell count, amount, referrals, leaderboard, lucky draw), 105 one-click templates, winner details and photo, accept / reject / ship workflow, public winners page, overall leaderboard.
- Profile with photo. Success and failure animations. Colourful sidebar.
- Blog and SEO pages (admin editable, server rendered, sitemap.xml, schema.org data).
- Admin: user edit, create, CSV import, bulk verify / suspend, analytics with charts, auto payout button.
- All new IDs (listing, withdrawal, transaction, giveaway, prize) are 10+ character mixed-case alphanumeric.
- Sell form no longer asks for a service before the screenshot. The first category is used and can be changed on the price step.
- Seller bot: Giveaways and Leaderboard.
