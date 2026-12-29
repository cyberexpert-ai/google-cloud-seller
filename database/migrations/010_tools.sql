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
