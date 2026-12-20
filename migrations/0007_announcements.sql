CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'event', 'maintenance', 'urgent')),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  title_en TEXT NOT NULL,
  title_zh TEXT NOT NULL,
  body_en TEXT NOT NULL,
  body_zh TEXT NOT NULL,
  starts_at INTEGER NOT NULL DEFAULT 0,
  ends_at INTEGER,
  published_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_announcements_active
  ON announcements (pinned DESC, published_at DESC);
