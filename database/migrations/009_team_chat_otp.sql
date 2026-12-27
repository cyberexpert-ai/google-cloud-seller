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
