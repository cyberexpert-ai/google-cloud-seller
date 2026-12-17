CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE SEQUENCE IF NOT EXISTS listing_number_seq START 10001;
CREATE SEQUENCE IF NOT EXISTS ticket_number_seq START 1001;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id bigint NOT NULL UNIQUE,
  username text, first_name text, last_name text, language_code text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','banned')),
  status_reason text,
  bot_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  notify_prefs jsonb NOT NULL DEFAULT '{"status":true,"referrals":true,"announcements":true}'::jsonb,
  channels_verified boolean NOT NULL DEFAULT false,
  channels_checked_at timestamptz,
  bot_blocked boolean NOT NULL DEFAULT false,
  last_active_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  ip text, user_agent text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user ON user_sessions(user_id);
CREATE INDEX idx_sessions_expires ON user_sessions(expires_at);

CREATE TABLE login_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_login_codes_hash ON login_codes(code_hash);

CREATE TABLE admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id bigint NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'superadmin',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  available numeric(14,2) NOT NULL DEFAULT 0 CHECK (available >= 0),
  hold numeric(14,2) NOT NULL DEFAULT 0 CHECK (hold >= 0),
  withdrawn numeric(14,2) NOT NULL DEFAULT 0 CHECK (withdrawn >= 0),
  pending_withdrawal numeric(14,2) NOT NULL DEFAULT 0 CHECK (pending_withdrawal >= 0),
  total_earned numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_earned >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_code text NOT NULL UNIQUE DEFAULT ('GCS-' || nextval('listing_number_seq')),
  user_id uuid NOT NULL REFERENCES users(id),
  listing_type text NOT NULL DEFAULT 'single' CHECK (listing_type IN ('single','bulk')),
  source text NOT NULL DEFAULT 'bot' CHECK (source IN ('bot','website')),
  project_name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  details text NOT NULL DEFAULT '',
  creation_date date NOT NULL,
  age_days integer NOT NULL,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','under_review','approved','rejected','paid')),
  price_quote numeric(14,2) NOT NULL DEFAULT 0,
  payment_amount numeric(14,2),
  admin_decision text,
  rejection_reason text,
  admin_note text,
  dedupe_key text NOT NULL,
  bulk_batch_id uuid,
  reviewed_by text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_listings_dedupe ON listings(dedupe_key) WHERE status <> 'rejected';
CREATE INDEX idx_listings_user ON listings(user_id, created_at DESC);
CREATE INDEX idx_listings_status ON listings(status, created_at);
CREATE INDEX idx_listings_batch ON listings(bulk_batch_id);

CREATE TABLE listing_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid REFERENCES listings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  is_temporary boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_attach_listing ON listing_attachments(listing_id);
CREATE INDEX idx_attach_temp ON listing_attachments(is_temporary, expires_at);

CREATE TABLE listing_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  from_status text, to_status text NOT NULL,
  reason text, changed_by text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_lsh_listing ON listing_status_history(listing_id, created_at);

CREATE TABLE bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('bank','upi')),
  holder_name text NOT NULL,
  bank_name text,
  ifsc text,
  account_number_enc text,
  upi_id_enc text,
  mask text NOT NULL,
  fingerprint text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, fingerprint)
);

CREATE TABLE withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  fee numeric(14,2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  net_amount numeric(14,2) NOT NULL CHECK (net_amount > 0),
  method text NOT NULL CHECK (method IN ('bank','upi')),
  bank_account_id uuid REFERENCES bank_accounts(id),
  details_enc text NOT NULL,
  details_mask text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','approved','rejected','paid')),
  rejection_reason text,
  payment_reference text,
  processed_by text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_wd_user ON withdrawals(user_id, created_at DESC);
CREATE INDEX idx_wd_status ON withdrawals(status, created_at);

CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  type text NOT NULL CHECK (type IN ('listing_earning','referral_reward','withdrawal','withdrawal_refund','admin_credit','admin_debit')),
  direction text NOT NULL CHECK (direction IN ('credit','debit')),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending','completed','failed','reversed')),
  description text NOT NULL,
  ref_type text, ref_id uuid,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_txn_user ON transactions(user_id, created_at DESC);

CREATE TABLE referral_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','qualified','expired','rejected')),
  qualified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_id <> referred_id)
);
CREATE INDEX idx_referrals_referrer ON referrals(referrer_id);

CREATE TABLE referral_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id uuid NOT NULL UNIQUE REFERENCES referrals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','credited','cancelled')),
  credited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mandatory_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  chat_ref text NOT NULL UNIQUE,
  url text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tutorials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  video_url text,
  image_urls text[] NOT NULL DEFAULT '{}',
  instructions text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_no bigint NOT NULL UNIQUE DEFAULT nextval('ticket_number_seq'),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_tickets_user ON support_tickets(user_id, created_at DESC);

CREATE TABLE support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user','admin')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_support_msgs ON support_messages(ticket_id, created_at);

CREATE TABLE broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('all','individual')),
  target_user_id uuid REFERENCES users(id),
  content_type text NOT NULL DEFAULT 'text' CHECK (content_type IN ('text','photo','video','document')),
  text text, media_ref text,
  buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sending','completed','interrupted','cancelled')),
  total integer NOT NULL DEFAULT 0, sent integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0, blocked integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL, title text NOT NULL, body text NOT NULL DEFAULT '',
  delivery_status text NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending','sent','failed','blocked','skipped')),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user ON notifications(user_id, created_at DESC);

CREATE TABLE admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_telegram_id text NOT NULL,
  action text NOT NULL,
  target_type text, target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON admin_audit_logs(created_at DESC);

CREATE TABLE system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  base_price numeric(14,2) NOT NULL DEFAULT 0 CHECK (base_price >= 0),
  min_age_days integer NOT NULL DEFAULT 0 CHECK (min_age_days >= 0),
  max_age_days integer NOT NULL DEFAULT 30 CHECK (max_age_days >= min_age_days),
  reduction_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (reduction_percent >= 0 AND reduction_percent <= 100),
  bonus numeric(14,2) NOT NULL DEFAULT 0 CHECK (bonus >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category, min_age_days)
);

-- Supporting tables for the additional features
CREATE TABLE user_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL, meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_activity_user ON user_activity(user_id, created_at DESC);

CREATE TABLE user_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_status text, to_status text NOT NULL, reason text, changed_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating integer CHECK (rating BETWEEN 1 AND 5),
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type text NOT NULL CHECK (target_type IN ('user','listing')),
  target_id uuid NOT NULL,
  note text NOT NULL,
  admin_telegram_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_notes_target ON admin_notes(target_type, target_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','wallets','listings','withdrawals','bank_accounts','transactions','referrals',
    'mandatory_channels','tutorials','support_tickets','broadcasts','pricing_rules','system_settings','admin_users']
  LOOP
    EXECUTE format('CREATE TRIGGER trg_%1$s_updated BEFORE UPDATE ON %1$s FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;
-- Categories start with a price of 0: the admin must configure real prices
-- (admin panel > Pricing, or /setprice in the bot) before any payout can be approved.
INSERT INTO pricing_rules (category, base_price, min_age_days, max_age_days) VALUES
  ('Compute Engine', 0, 0, 30),
  ('Cloud Storage', 0, 0, 30),
  ('BigQuery', 0, 0, 30),
  ('Other', 0, 0, 30)
ON CONFLICT DO NOTHING;

INSERT INTO tutorials (slug, title, description, instructions, position) VALUES
('how-to-sell', 'How to Sell',
 'Step-by-step guide to submitting a Google Cloud service listing.',
 E'1. Open "Sell Google Cloud Services" and choose Single Listing or Bulk Listing.\n2. Upload a clear screenshot of your Google Cloud console showing the project name, the service and its creation date.\n3. Enter the project name, a short description, the service type and the creation date (YYYY-MM-DD). The date must be within the allowed age limit.\n4. Add any extra service details that help reviewers verify the listing.\n5. Review the preview and price, then confirm. You receive a Listing ID such as GCS-10021.\n6. Track the status under My Accounts. Approved earnings are held until payment is confirmed, then move to your available balance.\n\nExample submission:\nProject name: demo-analytics-01\nService type: BigQuery\nCreation date: 2026-01-10\nDescription: New project with a BigQuery dataset, created this week.\n\nCommon mistakes:\n- Screenshot is blurry, cropped, or hides the project name or date.\n- Creation date does not match the screenshot.\n- The service is older than the allowed age limit.\n- Submitting the same project twice.\n- Including passwords, OTP codes, recovery codes or API keys. We NEVER ask for these. Do not send them to anyone.\n\nFAQ:\nQ: Do you need my Google password? A: No. Never share it.\nQ: How long does review take? A: Reviews are done manually; you are notified of every status change.\nQ: When can I withdraw? A: Once your available balance reaches the minimum withdrawal amount.',
 1),
('how-google-cloud-works', 'How Google Cloud Services Work',
 'Basics of Google Cloud projects, billing and secure ownership.',
 E'Projects: a Google Cloud project is the container for your resources (VMs, storage buckets, datasets). Every resource belongs to exactly one project, identified by a project name, ID and number.\n\nBilling: usage is charged to a billing account linked to the project. Free-tier and trial credits are subject to Google\'s own terms.\n\nCloud services: Compute Engine (virtual machines), Cloud Storage (object storage), BigQuery (analytics data warehouse) and many more.\n\nProject management: use IAM to control who can do what. Grant the minimum role needed and review members regularly.\n\nSecure ownership: never share your Google password, OTP, 2FA keys, recovery codes, API keys or service-account keys with anyone. Access should only ever be granted through Google\'s official IAM and billing tools.\n\nTransfers and authorization: where Google supports it, ownership and billing changes are performed by the owner inside the Google Cloud console following Google\'s official procedures. Make sure any activity complies with Google\'s Terms of Service.',
 2)
ON CONFLICT (slug) DO NOTHING;
