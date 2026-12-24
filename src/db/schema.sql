PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tutorial_url TEXT NOT NULL DEFAULT '',
  game_portal_url TEXT NOT NULL DEFAULT '',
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
PRAGMA user_version = 4;
