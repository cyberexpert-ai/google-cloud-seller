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
