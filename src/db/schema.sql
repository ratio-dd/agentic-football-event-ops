PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tutorial_url TEXT NOT NULL DEFAULT '',
  game_portal_url TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  next_team_seq INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workshops (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  position INTEGER NOT NULL CHECK(position > 0),
  url TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL DEFAULT '',
  UNIQUE(event_id, position),
  UNIQUE(id, event_id)
);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  code TEXT NOT NULL,
  qualified_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(event_id, code),
  UNIQUE(id, event_id)
);
CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  team_id TEXT NOT NULL,
  email TEXT NOT NULL,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id),
  UNIQUE(event_id, email)
);
CREATE INDEX IF NOT EXISTS idx_participants_team ON participants(event_id, team_id);
CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  game_portal_code TEXT NOT NULL CHECK(length(game_portal_code) > 0),
  workshop_id TEXT NOT NULL,
  team_id TEXT UNIQUE,
  assigned_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id),
  FOREIGN KEY(workshop_id, event_id) REFERENCES workshops(id, event_id),
  CHECK((team_id IS NULL AND assigned_at IS NULL) OR (team_id IS NOT NULL AND assigned_at IS NOT NULL)),
  UNIQUE(event_id, game_portal_code)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  action TEXT NOT NULL,
  team_id TEXT,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_event_created ON audit_log(event_id, created_at);
CREATE TABLE IF NOT EXISTS competitions (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  frozen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS competition_teams (
  event_id TEXT NOT NULL REFERENCES events(id),
  team_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY(event_id, team_id),
  UNIQUE(event_id, position),
  FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id)
);
CREATE TABLE IF NOT EXISTS tournaments (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  status TEXT NOT NULL CHECK(status IN ('group','knockout')),
  group_count INTEGER NOT NULL CHECK(group_count > 0),
  qualifiers_per_group INTEGER NOT NULL CHECK(qualifiers_per_group > 0),
  current_group_round INTEGER NOT NULL CHECK(current_group_round > 0),
  total_group_rounds INTEGER NOT NULL CHECK(total_group_rounds > 0),
  current_knockout_round INTEGER,
  total_knockout_rounds INTEGER,
  rules_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tournament_groups (
  event_id TEXT NOT NULL REFERENCES tournaments(event_id) ON DELETE CASCADE,
  group_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY(event_id, group_id),
  UNIQUE(event_id, position)
);
CREATE TABLE IF NOT EXISTS tournament_group_teams (
  event_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  team_id TEXT NOT NULL,
  slot INTEGER NOT NULL,
  PRIMARY KEY(event_id, team_id),
  UNIQUE(event_id, group_id, slot),
  FOREIGN KEY(event_id, group_id) REFERENCES tournament_groups(event_id, group_id) ON DELETE CASCADE,
  FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id)
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES tournaments(event_id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK(stage IN ('group','knockout')),
  group_id TEXT,
  round INTEGER NOT NULL CHECK(round > 0),
  placement TEXT NOT NULL DEFAULT '',
  team_a_id TEXT NOT NULL,
  team_b_id TEXT NOT NULL,
  source_a_id TEXT,
  source_b_id TEXT,
  source_a_outcome TEXT NOT NULL DEFAULT 'winner',
  source_b_outcome TEXT NOT NULL DEFAULT 'winner',
  score_a INTEGER,
  score_b INTEGER,
  status TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready','completed')),
  winner_id TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(team_a_id, event_id) REFERENCES teams(id, event_id),
  FOREIGN KEY(team_b_id, event_id) REFERENCES teams(id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_matches_event_stage_round ON matches(event_id, stage, round);
PRAGMA user_version = 7;
