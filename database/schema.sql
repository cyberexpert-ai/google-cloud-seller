-- FINZO CLOUD schema (PostgreSQL 14+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  email_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','banned','deletion_requested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users (lower(email));

CREATE TABLE IF NOT EXISTS user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  admin_id uuid,
  token_hash text NOT NULL UNIQUE,
  csrf_token text NOT NULL,
  ip text, user_agent text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions(user_id);

-- purpose: verify_email | telegram_link
CREATE TABLE IF NOT EXISTS email_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'verify_email',
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telegram_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  telegram_id bigint NOT NULL UNIQUE,
  username text,
  first_name text,
  linked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallets (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  available numeric(14,2) NOT NULL DEFAULT 0 CHECK (available >= 0),
  hold numeric(14,2) NOT NULL DEFAULT 0 CHECK (hold >= 0),
  withdrawn numeric(14,2) NOT NULL DEFAULT 0 CHECK (withdrawn >= 0),
  lifetime_earnings numeric(14,2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_code text NOT NULL,
  category_name text NOT NULL,
  base_price numeric(12,2) NOT NULL CHECK (base_price >= 0),
  min_age_days int NOT NULL DEFAULT 0,
  max_age_days int,
  age_bonus numeric(12,2) NOT NULL DEFAULT 0,
  eligibility_notes text,
  promo_price numeric(12,2),
  promo_starts_at timestamptz,
  promo_ends_at timestamptz,
  active_from timestamptz,
  active_until timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pricing_rules_cat_idx ON pricing_rules(category_code) WHERE active;

CREATE SEQUENCE IF NOT EXISTS listing_seq START 100000;
CREATE TABLE IF NOT EXISTS listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  category_code text NOT NULL,
  service_name text NOT NULL,
  description text,
  contact_email text,
  first_name text,
  surname text,
  service_created_at date,
  price numeric(12,2) NOT NULL DEFAULT 0,
  pricing_snapshot jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','under_review','approved','rejected','paid')),
  rejection_reason text,
  fingerprint text,
  source text NOT NULL DEFAULT 'web',
  bulk_batch_id uuid,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS listings_user_idx ON listings(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS listings_status_idx ON listings(status);
CREATE INDEX IF NOT EXISTS listings_fp_idx ON listings(fingerprint);
-- one active (non-rejected) listing per category+email, enforced race-safe by the database
CREATE UNIQUE INDEX IF NOT EXISTS listings_fp_active ON listings(fingerprint) WHERE status <> 'rejected';
CREATE INDEX IF NOT EXISTS listings_batch_idx ON listings(bulk_batch_id) WHERE bulk_batch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS listing_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes int NOT NULL,
  is_primary boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- exactly one primary screenshot per listing
CREATE UNIQUE INDEX IF NOT EXISTS listing_one_primary ON listing_attachments(listing_id) WHERE is_primary;

CREATE TABLE IF NOT EXISTS listing_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  from_status text, to_status text NOT NULL,
  note text, actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS txn_seq START 500000;
CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL CHECK (type IN ('listing_payment','referral_reward','withdrawal_hold','withdrawal_release','withdrawal_paid','admin_credit','admin_debit','fee')),
  amount numeric(14,2) NOT NULL,
  listing_id uuid REFERENCES listings(id),
  withdrawal_id uuid,
  status text NOT NULL DEFAULT 'completed',
  reference text,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS txn_user_idx ON transactions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('bank','upi')),
  holder_name text NOT NULL,
  encrypted_details text NOT NULL,   -- AES-256-GCM JSON
  masked text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  fee numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','approved','rejected','paid')),
  rejection_reason text,
  payment_reference text,
  idempotency_key text UNIQUE,
  processed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS withdrawals_user_idx ON withdrawals(user_id);

CREATE TABLE IF NOT EXISTS referral_codes (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES users(id),
  referred_id uuid NOT NULL UNIQUE REFERENCES users(id),
  qualified boolean NOT NULL DEFAULT false,
  qualified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_id <> referred_id)
);
CREATE TABLE IF NOT EXISTS referral_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id uuid NOT NULL UNIQUE REFERENCES referrals(id),
  referrer_id uuid NOT NULL REFERENCES users(id),
  amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'paid',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mandatory_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  chat_id text NOT NULL UNIQUE,
  url text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tutorial_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tutorials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES tutorial_categories(id) ON DELETE SET NULL,
  title text NOT NULL,
  body text,
  media_url text,
  media_path text,
  thumbnail_path text,
  media_type text CHECK (media_type IN ('image','video','link')),
  kind text NOT NULL DEFAULT 'tutorial' CHECK (kind IN ('tutorial','help','example','surname_video')),
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS ticket_seq START 1000;
CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  category text NOT NULL CHECK (category IN ('listing','payment','withdrawal','account','technical','other')),
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_user','resolved','closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  listing_id uuid REFERENCES listings(id),
  withdrawal_id uuid REFERENCES withdrawals(id),
  assigned_to uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tickets_user_idx ON support_tickets(user_id);
CREATE INDEX IF NOT EXISTS tickets_status_idx ON support_tickets(status);

CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user','admin')),
  sender_admin_id uuid,
  body text NOT NULL,
  attachment_path text,
  internal boolean NOT NULL DEFAULT false,
  read_by_user boolean NOT NULL DEFAULT false,
  read_by_admin boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'web',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS msgs_ticket_idx ON support_messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS support_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL,
  assigned_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text,
  channel_bot text NOT NULL DEFAULT 'seller',
  dedupe_key text,
  read boolean NOT NULL DEFAULT false,
  telegram_sent boolean NOT NULL DEFAULT false,
  web_pushed boolean NOT NULL DEFAULT false,
  email_queued boolean NOT NULL DEFAULT false,
  telegram_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS notif_user_idx ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  website boolean NOT NULL DEFAULT true,
  telegram boolean NOT NULL DEFAULT true,
  email boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, body text NOT NULL,
  created_by uuid, sent_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_roles (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS admin_permissions (
  role_id int NOT NULL REFERENCES admin_roles(id) ON DELETE CASCADE,
  permission text NOT NULL,
  PRIMARY KEY (role_id, permission)
);
CREATE TABLE IF NOT EXISTS admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role_id int NOT NULL REFERENCES admin_roles(id),
  telegram_id bigint,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid, action text NOT NULL, target_type text, target_id text,
  details jsonb, ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON admin_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS user_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL, ip text, details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid, to_email text NOT NULL, subject text NOT NULL,
  status text NOT NULL DEFAULT 'queued', error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  attempts int NOT NULL DEFAULT 0, last_error text,
  run_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_run_idx ON background_jobs(status, run_at);

CREATE TABLE IF NOT EXISTS banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, body text, link_url text,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS faqs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL, answer text NOT NULL,
  sort_order int NOT NULL DEFAULT 0, published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tutorial_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tutorial_id uuid NOT NULL REFERENCES tutorials(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tutorial_id)
);
CREATE TABLE IF NOT EXISTS admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
-- FINZO CLOUD 002: Firebase auth, dynamic listing fields, gift cards, GST, live chat, banners v2, sounds, branding, legal pages.
-- Safe to run on top of 001. Every statement is idempotent except the two constraint swaps, which drop-then-add.

-- ---------- users: Firebase / Google sign-in ----------
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider text NOT NULL DEFAULT 'password';
CREATE UNIQUE INDEX IF NOT EXISTS users_firebase_uid_unique ON users (firebase_uid) WHERE firebase_uid IS NOT NULL;

-- one-time tokens created by the Seller Bot so a website sign-up is linked to Telegram automatically
CREATE TABLE IF NOT EXISTS telegram_signup_tokens (
  token_hash text PRIMARY KEY,
  telegram_id bigint NOT NULL,
  username text, first_name text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- admin-editable sell form ----------
CREATE TABLE IF NOT EXISTS listing_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_key text NOT NULL UNIQUE,
  label text NOT NULL,
  field_type text NOT NULL DEFAULT 'text' CHECK (field_type IN ('text','textarea','email','date','number','select','image')),
  required boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  placeholder text, help_text text,
  options jsonb NOT NULL DEFAULT '[]',
  sort_order int NOT NULL DEFAULT 100,
  system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}';
INSERT INTO listing_fields(field_key,label,field_type,required,placeholder,help_text,sort_order,system) VALUES
 ('screenshot','Screenshot','image',true,NULL,'Upload ONE clear screenshot like the example shown.',10,true),
 ('email','Email address','email',true,'you@example.com','Your own email address.',20,true),
 ('first_name','First name','text',true,NULL,'Your own first name.',30,true),
 ('surname','Surname','text',true,NULL,'Your own surname. Tap "How to find your surname?" if you are unsure.',40,true),
 ('service_date','Account creation date','date',false,NULL,'The date the account/service was created (if applicable).',50,true)
ON CONFLICT (field_key) DO NOTHING;

-- ---------- support: live chat + 10-char ticket ids ----------
ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_category_check;
ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_category_check CHECK (category IN ('listing','payment','withdrawal','account','technical','other','chat','giftcard'));
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;

-- ---------- money: GST, order ids, payment proof, gift cards ----------
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check CHECK (type IN ('listing_payment','referral_reward','withdrawal_hold','withdrawal_release','withdrawal_paid','admin_credit','admin_debit','fee','giftcard_purchase','giftcard_refund'));

ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS order_id text;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS gst_amount numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS net_amount numeric(14,2);
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS proof_path text;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS channel_posted boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_order_id_unique ON withdrawals (order_id) WHERE order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS gift_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand text NOT NULL,
  name text NOT NULL,
  description text,
  price numeric(12,2) NOT NULL CHECK (price > 0),
  image_path text,
  stock int CHECK (stock IS NULL OR stock >= 0),   -- NULL = unlimited (provider/manual fulfilment)
  max_per_order int NOT NULL DEFAULT 10 CHECK (max_per_order > 0),
  provider_sku text,
  active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS gift_card_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  gift_card_id uuid NOT NULL REFERENCES gift_cards(id),
  card_name text NOT NULL,
  quantity int NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL,
  subtotal numeric(14,2) NOT NULL,
  gst_percent numeric(6,2) NOT NULL DEFAULT 0,
  gst_amount numeric(14,2) NOT NULL DEFAULT 0,
  total numeric(14,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','fulfilled','failed','refunded')),
  codes_encrypted text,
  provider text NOT NULL DEFAULT 'manual',
  provider_ref text, error text,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz
);
CREATE INDEX IF NOT EXISTS gift_orders_user_idx ON gift_card_orders (user_id, created_at DESC);

-- ---------- announcement banners v2 ----------
ALTER TABLE banners ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS audio_path text;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS button_text text;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published';
ALTER TABLE banners ADD COLUMN IF NOT EXISTS popup_seconds int NOT NULL DEFAULT 60;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS skippable boolean NOT NULL DEFAULT true;
ALTER TABLE banners ADD COLUMN IF NOT EXISTS sort_order int NOT NULL DEFAULT 100;

-- ---------- sounds, branding assets, legal pages ----------
CREATE TABLE IF NOT EXISTS sound_assets (
  event_key text PRIMARY KEY, file_path text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS site_assets (
  key text PRIMARY KEY, file_path text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS legal_pages (
  slug text PRIMARY KEY, title text NOT NULL, summary text, body text NOT NULL,
  sort_order int NOT NULL DEFAULT 100, published boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
-- Release 1.2: fees, profile photo, payout verification, provider configs, giveaways, CMS (blog + SEO pages).
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_path text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_note text;

ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS platform_fee numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS rbi_fee numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS payout_mode text NOT NULL DEFAULT 'manual';
ALTER TABLE withdrawals ADD COLUMN IF NOT EXISTS payout_provider_ref text;
ALTER TABLE gift_card_orders ADD COLUMN IF NOT EXISTS provider_fee numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE bank_accounts ADD COLUMN IF NOT EXISTS verified_name text;
ALTER TABLE bank_accounts ADD COLUMN IF NOT EXISTS verify_status text NOT NULL DEFAULT 'unchecked';

-- External provider settings (gift card supplier, payout, UPI name lookup). The API key is stored encrypted.
CREATE TABLE IF NOT EXISTS provider_configs (
  kind text PRIMARY KEY CHECK (kind IN ('giftcard','payout','upi_verify')),
  name text NOT NULL DEFAULT 'custom',
  base_url text NOT NULL DEFAULT '',
  encrypted_key text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS giveaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  period text NOT NULL DEFAULT 'custom' CHECK (period IN ('daily','weekly','monthly','custom')),
  criteria text NOT NULL DEFAULT 'sell_count' CHECK (criteria IN ('sell_count','sell_amount','referrals','leaderboard','lottery')),
  target numeric(14,2) NOT NULL DEFAULT 1,
  winners_count integer NOT NULL DEFAULT 1 CHECK (winners_count BETWEEN 1 AND 1000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  prize_title text NOT NULL,
  prize_description text,
  image_path text,
  winner_fields jsonb NOT NULL DEFAULT '[]'::jsonb,   -- what a winner must provide: [{key,label,type}]
  require_photo boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','ended','cancelled')),
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS giveaways_status_idx ON giveaways(status, ends_at);

CREATE TABLE IF NOT EXISTS giveaway_winners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  position integer NOT NULL DEFAULT 1,
  score numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'awaiting_details' CHECK (status IN ('awaiting_details','details_submitted','accepted','rejected','shipped','received')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  photo_path text,
  reject_reason text,
  admin_note text,
  show_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (giveaway_id, user_id)
);
CREATE INDEX IF NOT EXISTS gw_user_idx ON giveaway_winners(user_id);

-- Blog posts and SEO landing pages (admin editable, rendered server-side for search engines).
CREATE TABLE IF NOT EXISTS cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('blog','seo')),
  slug text NOT NULL,
  title text NOT NULL,
  excerpt text,
  body text NOT NULL DEFAULT '',
  cover_path text,
  meta_title text,
  meta_description text,
  keywords text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, slug)
);
-- Durable copy of uploaded files so they survive restarts on hosts without a persistent disk (e.g. Render free plan).
CREATE TABLE IF NOT EXISTS file_store (
  path       TEXT PRIMARY KEY,
  mime       TEXT,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Release 1.4: gift card as a withdrawal method, multiple gift card providers, provider call log.

CREATE TABLE IF NOT EXISTS gift_card_providers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  base_url      text NOT NULL DEFAULT '',
  encrypted_key text,
  config        jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Products reuse the existing gift_cards table (brand + denomination = price).
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS provider_id    uuid REFERENCES gift_card_providers(id) ON DELETE SET NULL;
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS for_withdrawal boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS gift_withdrawals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_code  text NOT NULL UNIQUE,
  user_id          uuid NOT NULL REFERENCES users(id),
  gift_card_id     uuid REFERENCES gift_cards(id) ON DELETE SET NULL,
  provider_id      uuid REFERENCES gift_card_providers(id) ON DELETE SET NULL,
  card_name        text NOT NULL,
  quantity         integer NOT NULL CHECK (quantity > 0),
  unit_value       numeric(12,2) NOT NULL CHECK (unit_value > 0),
  value            numeric(14,2) NOT NULL CHECK (value > 0),   -- card value requested
  fee              numeric(14,2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  total            numeric(14,2) NOT NULL CHECK (total > 0),   -- value + fee, reserved from the wallet
  mode             text NOT NULL DEFAULT 'manual' CHECK (mode IN ('manual','automatic')),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','completed','rejected','refunded')),
  provider_state   text CHECK (provider_state IN ('inflight','failed','unknown','ok')),
  attempts         integer NOT NULL DEFAULT 0,
  provider_ref     text,
  codes_encrypted  text,
  error            text,
  rejection_reason text,
  idempotency_key  text,
  processed_by     uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  completed_at     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS gift_withdrawals_idem ON gift_withdrawals(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS gift_withdrawals_user ON gift_withdrawals(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gift_withdrawals_status ON gift_withdrawals(status, created_at DESC);

CREATE TABLE IF NOT EXISTS provider_transactions (
  id            bigserial PRIMARY KEY,
  provider_kind text NOT NULL,
  provider_id   uuid,
  op            text NOT NULL,
  reference     text,
  outcome       text NOT NULL CHECK (outcome IN ('ok','error','timeout')),
  http_status   integer,
  duration_ms   integer,
  error         text,
  withdrawal_id uuid,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provider_transactions_created ON provider_transactions(created_at DESC);

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_type_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_type_check CHECK (type IN ('listing_payment','referral_reward','withdrawal_hold','withdrawal_release','withdrawal_paid','admin_credit','admin_debit','fee','giftcard_purchase','giftcard_refund','giftwd_hold','giftwd_release','giftwd_paid'));
-- Release 1.5: asynchronous provider orders (PROCESSING -> poll) and a new reference after a terminal provider failure.
ALTER TABLE gift_withdrawals ADD COLUMN IF NOT EXISTS ref_seq integer NOT NULL DEFAULT 0;
ALTER TABLE gift_withdrawals DROP CONSTRAINT IF EXISTS gift_withdrawals_provider_state_check;
ALTER TABLE gift_withdrawals ADD CONSTRAINT gift_withdrawals_provider_state_check CHECK (provider_state IN ('inflight','failed','unknown','ok','pending_provider'));
-- Release 1.6: gift card store (brands x denominations), SEO page templates.
CREATE TABLE IF NOT EXISTS gift_brands (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name        text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  sort_order  int NOT NULL DEFAULT 100,
  provider_id uuid REFERENCES gift_card_providers(id) ON DELETE SET NULL,
  denominations jsonb,                       -- NULL = use the global list
  image_ext   text NOT NULL DEFAULT 'png' CHECK (image_ext IN ('png','jpg','jpeg','webp','svg')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS managed   boolean NOT NULL DEFAULT false;
ALTER TABLE gift_cards ADD COLUMN IF NOT EXISTS brand_id  uuid REFERENCES gift_brands(id) ON DELETE SET NULL;
-- (release 1.8 replaces this index; it is only created while the 1.8 column does not exist yet, so re-running this file stays safe)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='gift_cards' AND column_name='is_custom') THEN
    CREATE UNIQUE INDEX IF NOT EXISTS gift_cards_managed_uq ON gift_cards (brand_id, price) WHERE managed;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS seo_templates (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,40}$'),
  name        text NOT NULL,
  description text,
  html        text NOT NULL,
  builtin     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS template_id text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS fields jsonb;

INSERT INTO gift_brands(slug,name,sort_order) VALUES
 ('ajio','AJIO',10),('amazon','Amazon',20),('flipkart','Flipkart',30),('myntra','Myntra',40),
 ('swiggy','Swiggy',50),('zomato','Zomato',60),('google-play','Google Play',70),('bigbasket','BigBasket',80)
ON CONFLICT (slug) DO NOTHING;
-- Release 1.8: one photo per gift brand, Custom variant, rejection proofs, WhatsApp, AI assistant.
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS description    text;
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS category       text;
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS image_path     text;            -- admin upload (media file name); NULL = repository file gift-card-images/<slug>.png
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS custom_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS custom_min     numeric(12,2) NOT NULL DEFAULT 500;
ALTER TABLE gift_brands ADD COLUMN IF NOT EXISTS custom_max     numeric(12,2) NOT NULL DEFAULT 50000;
ALTER TABLE gift_cards  ADD COLUMN IF NOT EXISTS is_custom      boolean NOT NULL DEFAULT false;
ALTER TABLE gift_cards  ADD COLUMN IF NOT EXISTS custom_min     numeric(12,2);
ALTER TABLE gift_cards  ADD COLUMN IF NOT EXISTS custom_max     numeric(12,2);
DROP INDEX IF EXISTS gift_cards_managed_uq;
CREATE UNIQUE INDEX IF NOT EXISTS gift_cards_managed_fixed_uq  ON gift_cards (brand_id, price) WHERE managed AND NOT is_custom;
CREATE UNIQUE INDEX IF NOT EXISTS gift_cards_managed_custom_uq ON gift_cards (brand_id) WHERE managed AND is_custom;
-- the old seed brand "Amazon" becomes "Amazon Pay" (the brand name used in the new catalogue)
UPDATE gift_brands SET slug='amazon-pay', name='Amazon Pay' WHERE slug='amazon' AND NOT EXISTS (SELECT 1 FROM gift_brands WHERE slug='amazon-pay');

-- Optional screenshot an admin attaches when rejecting something. One row per rejected item.
CREATE TABLE IF NOT EXISTS rejection_proofs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('listing','withdrawal','gift_withdrawal')),
  ref_id     uuid NOT NULL,
  file_path  text NOT NULL,
  admin_id   uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, ref_id)
);

-- WhatsApp (Cloud API). Nothing here is used unless the WhatsApp environment variables are set.
CREATE TABLE IF NOT EXISTS whatsapp_links (
  user_id   uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  wa_id     text NOT NULL UNIQUE,
  linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS whatsapp_link_codes (
  code       text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  wa_id      text PRIMARY KEY,
  state      jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS whatsapp_seen (
  message_id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- AI assistant: short per-user chat history and a daily counter for rate limiting.
CREATE TABLE IF NOT EXISTS ai_messages (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('user','model')),
  content    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_messages_user ON ai_messages (user_id, id DESC);
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS whatsapp_sent boolean NOT NULL DEFAULT false;
-- 1.9: team pages, public live chat, verified phone numbers, brand name.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_verified_uq ON users (phone) WHERE phone_verified AND phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS team_members (
  id bigserial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  title text NOT NULL,
  department text,
  bio text,
  photo_path text,
  photo_w int,
  photo_h int,
  is_founder boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 1000,
  links jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_members_pub_idx ON team_members (published, sort_order);

CREATE TABLE IF NOT EXISTS live_chats (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  guest_token_hash text UNIQUE,
  guest_name text,
  guest_contact text,
  status text NOT NULL DEFAULT 'open',
  unread_admin int NOT NULL DEFAULT 0,
  unread_user int NOT NULL DEFAULT 0,
  ip_hash text,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS live_chats_user_idx ON live_chats (user_id, status);
CREATE INDEX IF NOT EXISTS live_chats_last_idx ON live_chats (status, last_message_at DESC);
CREATE TABLE IF NOT EXISTS live_chat_messages (
  id bigserial PRIMARY KEY,
  chat_id bigint NOT NULL REFERENCES live_chats(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user','admin','system')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS live_chat_messages_idx ON live_chat_messages (chat_id, id);

UPDATE system_settings SET value='"ZOVO Seller"'::jsonb WHERE key='site_name' AND value::text IN ('"FINZO CLOUD"','"Finzo Cloud"');
-- 2.1: personal tools for sellers (preferences, goals, notes, favourites, feedback) and admin helpers (user notes, canned replies, tasks).
CREATE TABLE IF NOT EXISTS user_prefs (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, prefs jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS user_goals (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL, target numeric(14,2) NOT NULL CHECK (target > 0), saved numeric(14,2) NOT NULL DEFAULT 0 CHECK (saved >= 0),
  due date, done boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS user_goals_idx ON user_goals (user_id, done);
CREATE TABLE IF NOT EXISTS user_notes (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL, pinned boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS user_notes_idx ON user_notes (user_id, pinned DESC, id DESC);
CREATE TABLE IF NOT EXISTS user_favorites (user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, ref text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, ref));
CREATE TABLE IF NOT EXISTS user_feedback (
  id bigserial PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'feedback' CHECK (kind IN ('feedback','feature','bug')),
  rating int CHECK (rating BETWEEN 1 AND 5), body text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','planned','done','declined')),
  admin_note text, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS user_feedback_idx ON user_feedback (status, id DESC);
CREATE TABLE IF NOT EXISTS admin_user_notes (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, admin_id uuid,
  body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS admin_user_notes_idx ON admin_user_notes (user_id, id DESC);
CREATE TABLE IF NOT EXISTS canned_replies (id bigserial PRIMARY KEY, title text NOT NULL, body text NOT NULL, sort_order int NOT NULL DEFAULT 100, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS admin_tasks (id bigserial PRIMARY KEY, title text NOT NULL, done boolean NOT NULL DEFAULT false, due date, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE live_chats ADD COLUMN IF NOT EXISTS tags text NOT NULL DEFAULT '';
ALTER TABLE live_chats ADD COLUMN IF NOT EXISTS admin_note text NOT NULL DEFAULT '';
INSERT INTO canned_replies (title, body, sort_order) SELECT * FROM (VALUES
 ('Greeting', 'Hello! Thanks for contacting us. How can we help you today?', 10),
 ('Listing under review', 'Your listing is under review. Most reviews finish within 24 hours. We will notify you as soon as it is approved.', 20),
 ('Withdrawal timing', 'Withdrawals are processed after a quick safety check, usually within 1-2 business days. You can follow the status under Withdrawal History.', 30),
 ('Never share codes', 'For your safety, we never ask for your password, OTP, or gift card code in chat. Please do not share them with anyone.', 40),
 ('Need a screenshot', 'Could you please send a clear screenshot of the problem and your listing or withdrawal code?', 50),
 ('Closing', 'Glad we could help. If you need anything else, just open the chat again. Have a great day!', 60)
) v(a,b,c) WHERE NOT EXISTS (SELECT 1 FROM canned_replies);
-- Release 2.2: company portfolio, team CMS, blog categories/tags, SEO manager, redirects, audits.
-- Additive only: no existing column or row is changed or dropped. Rollback notes are at the bottom.

-- ---- team members: richer profile ----
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS intro text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS responsibilities jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS achievements jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS projects jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS experience jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS photo_alt text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_path text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_w int;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_h int;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS cover_alt text;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS joined_on date;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS public_email text;
CREATE INDEX IF NOT EXISTS team_members_pub_idx ON team_members (published, is_founder DESC, sort_order);

CREATE TABLE IF NOT EXISTS team_departments (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---- blog: categories and tags on top of cms_pages ----
CREATE TABLE IF NOT EXISTS blog_categories (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS category_id int REFERENCES blog_categories(id) ON DELETE SET NULL;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS canonical_url text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS cover_alt text;
ALTER TABLE cms_pages ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS cms_pages_blog_idx ON cms_pages (kind, status, published_at DESC);
CREATE INDEX IF NOT EXISTS cms_pages_cat_idx ON cms_pages (category_id);

-- ---- company pages (about, mission, vision, history, careers, press, achievements, leadership intro) ----
CREATE TABLE IF NOT EXISTS company_pages (
  slug text PRIMARY KEY,
  title text NOT NULL,
  meta_description text,
  body text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---- SEO manager: per-path overrides ----
CREATE TABLE IF NOT EXISTS seo_settings (
  path text PRIMARY KEY,
  title text,
  description text,
  keywords text,
  canonical text,
  robots text,
  og_image text,
  twitter_image text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redirects (
  id serial PRIMARY KEY,
  from_path text NOT NULL UNIQUE,
  to_path text NOT NULL,
  code int NOT NULL DEFAULT 301 CHECK (code IN (301, 302)),
  active boolean NOT NULL DEFAULT true,
  hits int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS seo_audits (
  id serial PRIMARY KEY,
  run_at timestamptz NOT NULL DEFAULT now(),
  pages int NOT NULL DEFAULT 0,
  issue_count int NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb
);

-- ---- testimonials: shown on the home page only when the admin adds a real, permitted quote ----
CREATE TABLE IF NOT EXISTS testimonials (
  id serial PRIMARY KEY,
  name text NOT NULL,
  role text,
  quote text NOT NULL,
  published boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---- seed: departments and blog categories (idempotent) ----
INSERT INTO team_departments(slug,name,sort_order) VALUES
 ('executive-leadership','Executive Leadership',10),('engineering','Technology & Software',20),('product-design','Product & Design',30),
 ('operations','Operations',40),('finance','Finance & Accounting',50),('marketing','Marketing',60),('security','Security & Compliance',70),
 ('people','Human Resources',80),('customer-support','Customer Support',90)
ON CONFLICT DO NOTHING;
INSERT INTO blog_categories(slug,name,description,sort_order) VALUES
 ('guides','Guides','Step-by-step guides for sellers.',10),('payouts','Payouts','UPI, bank and gift card withdrawals.',20),
 ('security','Security','How we keep accounts and payouts safe.',30),('product','Product','What is new on the platform.',40)
ON CONFLICT DO NOTHING;

-- Rollback (manual, only if ever needed): DROP TABLE testimonials, seo_audits, redirects, seo_settings, company_pages, team_departments;
-- ALTER TABLE cms_pages DROP COLUMN category_id, tags, canonical_url, cover_alt, featured; DROP TABLE blog_categories;
-- ALTER TABLE team_members DROP the columns added above. Data in older columns is never touched by this migration.
