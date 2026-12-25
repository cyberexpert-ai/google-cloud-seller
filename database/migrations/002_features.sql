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
