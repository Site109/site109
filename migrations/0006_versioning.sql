ALTER TABLE leaderboard_entries ADD COLUMN app_version TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE run_sessions ADD COLUMN client_version TEXT NOT NULL DEFAULT 'legacy';
