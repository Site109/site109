CREATE TABLE IF NOT EXISTS run_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('operation', 'endless')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('safe', 'euclid', 'keter')),
  status TEXT NOT NULL CHECK (status IN ('active', 'finished', 'abandoned', 'rejected')),
  wave INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 200,
  kills INTEGER NOT NULL DEFAULT 0,
  shots INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  game_time REAL NOT NULL DEFAULT 0,
  reinforce_armed INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  wave_started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  chain_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS run_sessions_user_idx ON run_sessions(user_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS anticheat_flags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  run_id TEXT,
  reason TEXT NOT NULL,
  severity INTEGER NOT NULL,
  details_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS anticheat_flags_user_idx ON anticheat_flags(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS account_bans (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  banned_at INTEGER NOT NULL
);
