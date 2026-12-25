# FINZO CLOUD

Cloud selling platform: responsive website + Telegram Mini App + Seller Bot + Support Bot + Admin dashboard, all on **one** Node/Express backend and **one** PostgreSQL database.

```
Website / Mini App / Admin ──► Express API ──► PostgreSQL
Seller Bot (Telegraf) ───────►  services  ──►  (listings, wallet, tickets, notifications, jobs)
Support Bot (Telegraf) ──────►
Worker ─► job queue (PostgreSQL) ─► Telegram push + email;  Socket.IO ─► live website/admin updates
```

## Read this first: honest status

**Verified in the build sandbox**
- `node --check` on all 40 JS files: 0 errors.
- 28 unit tests pass (pricing incl. promotions/expiry, Telegram `initData` verification, bulk CSV validation, AES-GCM payout encryption, media file-signature validation, admin role permissions).
- `database/migrations/001_init.sql` and `database/seeds/seed.sql` run on a real PostgreSQL 16 (38 tables; seed is re-runnable). All new admin/user SQL (reconciliation, timelines, analytics, duplicates, referral history, tutorial progress) executed without error. DB constraints verified: unique email, one active listing per category+email, non-negative wallets, no self-referral.

**NOT verified (could not be done offline)**
- `npm install` was impossible in the sandbox, so the **server, both bots and the website were never run end-to-end**, and nothing was tested against the real Telegram API or an SMTP server.
- The DB-backed integration test (`tests/integration.test.js`) is written but was **not executed** (needs the `pg` package). It covers: duplicate email, login, password reset, listing identity validation, one-active-listing rule, wallet credit, referral reward, bulk-less sync of web/bot listings, concurrent-withdrawal overspend, withdrawal reject/paid, support isolation, notification dedupe, ledger reconciliation.
- Run before going live: `npm install && TEST_DATABASE_URL=postgres://… npm test` (use a throw-away DB: the test drops the `public` schema). Expect to fix small integration bugs.
- No bot is "operational" until you add real tokens and deploy. No payment is processed (see below). Email is logged as `skipped` (never "sent") without SMTP settings.

**Deliberate deviations from the brief**
| Brief | Delivered | Why |
|---|---|---|
| Prisma ORM | `pg` + plain SQL migrations | Prisma needs `prisma generate` against a live DB and could not be verified here; the SQL is tested and uses `SELECT … FOR UPDATE` directly |
| Redis + BullMQ | PostgreSQL job queue (`background_jobs`, `FOR UPDATE SKIP LOCKED`, retries, admin retry) | no extra service; `REDIS_URL` reserved |
| Cloud storage + signed upload URLs | local disk (`STORAGE_DIR`, Render persistent disk); uploads go through authenticated API routes; listing screenshots only readable by owner/admin | S3 needs your credentials |
| Payment provider | manual payouts: admin sends money, then enters the verified reference and marks **Paid** | no gateway credentials supplied; nothing is faked |
| SMS | env placeholders only | no SMS feature specified |

**What the submission form collects:** screenshot, email address, first name, surname, creation date, category, optional description. It never collects passwords, OTPs or authentication keys — there is no field, API parameter, bot step, CSV column or DB column for them. First name/surname are typed by the user; nothing is auto-extracted. Please make sure your use of this marketplace complies with the terms of the services being sold and local law; the admin-editable instruction text tells sellers never to include credentials.

## Quick start (local)

```bash
npm install
cp .env.example .env               # fill values (see Credentials)
npm run migrate:seed               # applies database/migrations + sample categories/settings
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at-least-12-chars' npm run create-admin
BOT_MODE=polling npm run dev       # website http://localhost:3000   admin http://localhost:3000/superadmin/
```
Scripts: `npm run check` (syntax), `npm test` (unit; integration auto-skips without `TEST_DATABASE_URL`).

## Credentials — where to get each
- `DATABASE_URL`: managed PostgreSQL (Render Postgres via `render.yaml`, Supabase, Neon). `DATABASE_SSL=true` for managed DBs.
- `BOT_TOKEN`, `SUPPORT_BOT_TOKEN`: Telegram → @BotFather → `/newbot` (once per bot). Put the usernames you choose in `TELEGRAM_SELLER_USERNAME` / `TELEGRAM_SUPPORT_USERNAME` (without `@`). Revoke (`/revoke`) any token that was ever shared publicly.
- Mini App: @BotFather → `/newapp` (or `/setmenubutton`) → URL = `WEBSITE_URL` (must be https).
- `ADMIN_TELEGRAM_ID`: your numeric Telegram ID (e.g. via @userinfobot). It skips channel-membership gating in the Seller Bot. Web admin login uses the email/password from `create-admin`.
- `TELEGRAM_WEBHOOK_SECRET`: random string `[A-Za-z0-9_-]` (auto-generated on Render).
- `SESSION_SECRET`: `openssl rand -hex 32`. `DATA_ENCRYPTION_KEY`: `openssl rand -hex 32` (exactly 64 hex chars). **Back up the encryption key** — payout details cannot be decrypted without it.
- `EMAIL_*`: any SMTP provider (Brevo, Mailgun SMTP, Amazon SES SMTP, Gmail app password).
- Mandatory channels: make the Seller Bot an **administrator** of each channel, then add it in Admin → Mandatory Channels (`@username` or `-100…` id).

## Deploy on Render
1. `git init && git add . && git commit -m "FINZO CLOUD" && git branch -M main && git remote add origin <your-repo> && git push -u origin main` (`.env` is git-ignored).
2. Render → New → **Blueprint** → pick the repo. `render.yaml` creates: PostgreSQL (`finzo-cloud-db`), the **web** service (website, API, admin, both bots in webhook mode, 10 GB disk at `/var/data`, `/health` check) and the **worker** (job queue).
3. Fill the `sync: false` variables on both services (tokens, `WEBSITE_URL` = your `https://….onrender.com`, `API_BASE_URL`, `DATA_ENCRYPTION_KEY`, email vars).
4. Deploy. The container runs migrations + seed, then starts; webhooks are registered automatically with your secret. Run `npm run create-admin` once in the Render shell, then log in at `/superadmin/`.
5. Rules: never run polling and webhook for the same bot (`BOT_MODE`); with polling run exactly one instance; bot conversation state is in memory, so keep **one web instance** (or move state to Redis first). Graceful shutdown (SIGTERM) is implemented for web and worker.
6. Backups: enable automated backups/PITR on the database plan. The admin health page states that backup status is provider-managed rather than faking it.

## Features
- **Auth**: Argon2id, unique lower-case email (DB unique index), email verification, forgot/reset (revokes all sessions), HTTP-only cookie sessions, CSRF token, suspension/ban, deletion request, session & device list with sign-out, login/security activity. Mini App: HMAC-verified `initData`; Telegram ID only comes from verified payload or a one-time website-generated link code; one Telegram ↔ one account.
- **Selling (website + bot, same service)**: 7 steps — screenshot (with admin example images + instructions) → email → first name → surname (**"How to Find Your Surname?"** button, modal video player, dismissible auto-prompt when the field is focused, also a button inside the bot that sends the video) → creation date & category → automatic price → preview (screenshot, email, names, date, category, price, eligibility rules) with Confirm / Edit / Cancel. One screenshot per listing (DB-enforced), magic-byte + MIME + size validation.
- **Surname Tutorial Video**: Admin → Content → *Surname Tutorial Video*: upload/replace/delete MP4/WebM (limit `max_video_mb`), optional thumbnail, written explanation, preview. Nothing hardcoded. Same data feeds website and Seller Bot (bot falls back to a link if Telegram rejects the file size).
- **Bulk**: CSV/pipe-text, downloadable template, row validation (email, names, category, date, duplicates), error report download, summary, same service for website and bot.
- **Duplicates**: one active (non-rejected) listing per category + email, enforced by a partial unique index.
- **Pricing**: categories, base price, age bounds, age bonus, eligibility notes, promotional price with start/end, rule activation window; pricing snapshot stored on each listing.
- **Wallet**: single DB transaction + row locks, `CHECK(available >= 0)`, idempotency keys, AES-256-GCM encrypted payout details with masking, admin reveal is permission-gated and audited, supported methods/min/max/fee/processing-time configurable, CSV wallet statement, printable receipts, admin **financial reconciliation** (ledger vs stored balances).
- **Referrals**: unique code, self-referral blocked by `CHECK`, one reward per referral (`UNIQUE`), campaign dates/cap/eligibility window/qualification threshold configurable, referral history.
- **Support**: one ticket store for website, Support Bot and admin; messages keep their source; rejected listings, payments and withdrawals shown automatically for the authenticated user; internal notes never reach users; assignment, priority, status, search.
- **Admin** (`/superadmin/`): dashboard stats, analytics, daily/monthly reports, users (search, suspend/ban/unban, balance, timeline, notes), listings (incl. seller details, duplicate flags), bulk submissions, withdrawals, wallets, transactions, payment history, reconciliation, CSV exports (formula-injection safe), referrals, tickets, notification & failed-delivery monitor with retry, email logs, broadcast/announcements, tutorials/help/examples/Surname video, FAQs, banners, pricing, channels, grouped system settings, admins & roles, audit logs, system event logs, health. Roles: Super Admin, Finance Admin, Listing Moderator, Support Agent, Read-only; system-wide settings, pricing, channels, broadcast and admin management are Super-Admin-only.
- **User extras**: dashboard (stats, quick actions, wallet overview, recent listings, announcements, banners, profile completion), global search, listing export, tutorial progress, FAQ, light/dark theme, Telegram Mini App integration (BackButton, MainButton on the sell wizard, theme, safe-area).

## API summary
JSON under `/api`; state-changing calls need `X-CSRF-Token` (from login or `/auth/me`).
- `auth`: `POST /auth/register|login|logout|forgot|reset|change-password|request-deletion|telegram|telegram/link|telegram/link-code`, `GET /auth/verify|me`
- user: `GET /dashboard|categories|quote|examples|surname-video|listings|listings/:id|listings-export|wallet|wallet-statement|transactions|receipts/:code|withdrawals|referrals|referral-history|leaderboard|tickets|tickets/:id|notifications|tutorials|faqs|banners|announcements|sessions|security-activity|search|profile-completion|support-context`; `POST /listings` (multipart `screenshot`, `email`, `firstName`, `surname`, `category`, `serviceDate`), `/bulk/preview|submit|error-report`, `GET /bulk/template`, `/payout-accounts`, `/withdrawals` (`Idempotency-Key`), `/tickets`, `/tickets/:id/reply`, `/tutorials/:id/progress`
- admin `/api/admin/*`: login, stats, analytics, reports, users(+status/balance/timeline/notes), listings(+status), withdrawals(+action), wallets, transactions, payments, reconciliation, export/:what, pricing, settings, channels, content(+upload, clear-media), faqs, banners, tickets, broadcast, admins, audit-logs, events, health, jobs/retry, notifications-monitor, email-logs, bulk-submissions, duplicates, referrals.

## Security notes
Helmet + CSP, global and auth rate limits, duplicate-request guard, CSRF, parameterised SQL only, escaped output in the SPA, upload validation (MIME + magic bytes + size, random file names), owner-only screenshot access, secrets only from env, audit log on admin writes, webhook secret check, Argon2id. Known gaps: no 2FA for admins, uploads on local disk, in-memory bot state and duplicate-request cache (single instance), no malware scanning of uploads.
