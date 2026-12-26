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
