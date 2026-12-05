CREATE TABLE IF NOT EXISTS account_saves (
  user_id TEXT PRIMARY KEY REFERENCES account_users(id) ON DELETE CASCADE,
  records_json TEXT NOT NULL DEFAULT '{}',
  settings_json TEXT NOT NULL DEFAULT '{}',
  checkpoint_json TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('operation', 'endless')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('safe', 'euclid', 'keter')),
  score INTEGER NOT NULL,
  wave INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  accuracy INTEGER NOT NULL,
  intact INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('win', 'kia', 'lost')),
  achieved_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, mode, difficulty)
);

CREATE INDEX IF NOT EXISTS leaderboard_rank_idx
  ON leaderboard_entries(mode, difficulty, score DESC, wave DESC, duration_sec ASC, achieved_at ASC);
