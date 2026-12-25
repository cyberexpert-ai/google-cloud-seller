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
