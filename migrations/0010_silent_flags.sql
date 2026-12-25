CREATE TABLE IF NOT EXISTS silent_flags (
  key TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  payload_json TEXT,
  updated_at INTEGER NOT NULL
);
