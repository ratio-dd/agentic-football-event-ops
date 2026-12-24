// Only the prior minimal schema is migrated. The original event-ops database stays separate.
export function migrateV1(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const configs = [];
    for (const event of db.prepare('SELECT id FROM events').all()) {
      const rows = db.prepare('SELECT DISTINCT workshop_url, workshop_code, game_portal_url FROM resources WHERE event_id = ?').all(event.id);
      if (rows.length > 1) throw new Error('旧资源包含不同公共入口，不能自动合并。请保留原库并先统一活动入口。');
      if (rows.length) configs.push({ eventId: event.id, ...rows[0] });
    }
    db.exec(`ALTER TABLE events ADD COLUMN workshop_url TEXT NOT NULL DEFAULT '';
      ALTER TABLE events ADD COLUMN workshop_code TEXT NOT NULL DEFAULT '';
      ALTER TABLE events ADD COLUMN game_portal_url TEXT NOT NULL DEFAULT '';
      CREATE TABLE resources_v2 (
        id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
        game_portal_code TEXT NOT NULL CHECK(length(game_portal_code) > 0), team_id TEXT UNIQUE,
        assigned_at TEXT, created_at TEXT NOT NULL,
        FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id),
        CHECK((team_id IS NULL AND assigned_at IS NULL) OR (team_id IS NOT NULL AND assigned_at IS NOT NULL)),
        UNIQUE(event_id, game_portal_code));
      INSERT INTO resources_v2 SELECT id, event_id, game_portal_code, team_id, assigned_at, created_at FROM resources;
      DROP TABLE resources;
      ALTER TABLE resources_v2 RENAME TO resources;`);
    const update = db.prepare('UPDATE events SET workshop_url = ?, workshop_code = ?, game_portal_url = ? WHERE id = ?');
    for (const c of configs) update.run(c.workshop_url, c.workshop_code, c.game_portal_url, c.eventId);
    db.exec('PRAGMA user_version = 2; COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function migrateV2(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE workshops (
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
      position INTEGER NOT NULL CHECK(position > 0), url TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '',
      UNIQUE(event_id, position), UNIQUE(id, event_id));
      INSERT INTO workshops SELECT id || ':workshop-1', id, 1, workshop_url, workshop_code FROM events;
      CREATE TABLE resources_v3 (
        id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id),
        game_portal_code TEXT NOT NULL CHECK(length(game_portal_code) > 0), workshop_id TEXT NOT NULL,
        team_id TEXT UNIQUE, assigned_at TEXT, created_at TEXT NOT NULL,
        FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id),
        FOREIGN KEY(workshop_id, event_id) REFERENCES workshops(id, event_id),
        CHECK((team_id IS NULL AND assigned_at IS NULL) OR (team_id IS NOT NULL AND assigned_at IS NOT NULL)),
        UNIQUE(event_id, game_portal_code));
      INSERT INTO resources_v3 SELECT id, event_id, game_portal_code, event_id || ':workshop-1', team_id, assigned_at, created_at FROM resources;
      DROP TABLE resources;
      ALTER TABLE resources_v3 RENAME TO resources;
      ALTER TABLE events DROP COLUMN workshop_url;
      ALTER TABLE events DROP COLUMN workshop_code;`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Workshop 关联升级校验失败，原数据已保留');
    db.exec('PRAGMA user_version = 3; COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function migrateV3(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE participants_v4 (
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), team_id TEXT NOT NULL,
      email TEXT NOT NULL, completed_at TEXT, created_at TEXT NOT NULL,
      FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id), UNIQUE(event_id, email));
      INSERT INTO participants_v4 SELECT id, event_id, team_id, email, completed_at, created_at FROM participants;
      DROP TABLE participants;
      ALTER TABLE participants_v4 RENAME TO participants;
      CREATE INDEX IF NOT EXISTS idx_participants_team ON participants(event_id, team_id);
      CREATE TABLE IF NOT EXISTS audit_log (
        id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id), action TEXT NOT NULL,
        team_id TEXT, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_audit_event_created ON audit_log(event_id, created_at);`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('参与者队伍关系升级校验失败，原数据已保留');
    db.exec('PRAGMA user_version = 4; COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
