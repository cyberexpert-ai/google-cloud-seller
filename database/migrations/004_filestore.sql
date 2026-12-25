-- Durable copy of uploaded files so they survive restarts on hosts without a persistent disk (e.g. Render free plan).
CREATE TABLE IF NOT EXISTS file_store (
  path       TEXT PRIMARY KEY,
  mime       TEXT,
  data       BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
