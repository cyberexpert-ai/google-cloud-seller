-- Release 1.5: asynchronous provider orders (PROCESSING -> poll) and a new reference after a terminal provider failure.
ALTER TABLE gift_withdrawals ADD COLUMN IF NOT EXISTS ref_seq integer NOT NULL DEFAULT 0;
ALTER TABLE gift_withdrawals DROP CONSTRAINT IF EXISTS gift_withdrawals_provider_state_check;
ALTER TABLE gift_withdrawals ADD CONSTRAINT gift_withdrawals_provider_state_check CHECK (provider_state IN ('inflight','failed','unknown','ok','pending_provider'));
