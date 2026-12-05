PRAGMA foreign_keys = OFF;

CREATE TABLE leaderboard_entries_v2 (
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('operation', 'endless', 'collective', 'collective_endless')),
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

INSERT INTO leaderboard_entries_v2 (user_id, mode, difficulty, score, wave, kills, accuracy, intact, duration_sec, outcome, achieved_at)
SELECT user_id, mode, difficulty, score, wave, kills, accuracy, intact, duration_sec, outcome, achieved_at FROM leaderboard_entries;

DROP TABLE leaderboard_entries;
ALTER TABLE leaderboard_entries_v2 RENAME TO leaderboard_entries;

CREATE INDEX IF NOT EXISTS leaderboard_rank_idx
  ON leaderboard_entries(mode, difficulty, score DESC, wave DESC, duration_sec ASC, achieved_at ASC);

CREATE TABLE run_sessions_v2 (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('operation', 'endless', 'collective', 'collective_endless')),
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

INSERT INTO run_sessions_v2 (id, user_id, mode, difficulty, status, wave, score, credits, kills, shots, hits, game_time, reinforce_armed, started_at, wave_started_at, updated_at, chain_hash)
SELECT id, user_id, mode, difficulty, status, wave, score, credits, kills, shots, hits, game_time, reinforce_armed, started_at, wave_started_at, updated_at, chain_hash FROM run_sessions;

DROP TABLE run_sessions;
ALTER TABLE run_sessions_v2 RENAME TO run_sessions;

CREATE INDEX IF NOT EXISTS run_sessions_user_idx ON run_sessions(user_id, status, updated_at DESC);

PRAGMA foreign_keys = ON;
