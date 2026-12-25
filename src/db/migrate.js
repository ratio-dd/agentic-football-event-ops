import { withTransaction } from './transaction.js';

// Only the prior minimal schema is migrated. The original event-ops database stays separate.
export function migrateV1(db) {
  withTransaction(db, () => {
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
    db.exec('PRAGMA user_version = 2');
  });
}

export function migrateV2(db) {
  withTransaction(db, () => {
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
    db.exec('PRAGMA user_version = 3');
  });
}

export function migrateV3(db) {
  withTransaction(db, () => {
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
    db.exec('PRAGMA user_version = 4');
  });
}

export function migrateV4(db) {
  withTransaction(db, () => {
    db.exec(`ALTER TABLE teams ADD COLUMN qualified_at TEXT;
      CREATE TABLE IF NOT EXISTS competitions (
        event_id TEXT PRIMARY KEY REFERENCES events(id), frozen_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS competition_teams (
        event_id TEXT NOT NULL REFERENCES events(id), team_id TEXT NOT NULL, position INTEGER NOT NULL,
        PRIMARY KEY(event_id, team_id), UNIQUE(event_id, position),
        FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id));
      CREATE TABLE IF NOT EXISTS tournaments (
        event_id TEXT PRIMARY KEY REFERENCES events(id),
        status TEXT NOT NULL CHECK(status IN ('group','knockout')),
        group_count INTEGER NOT NULL CHECK(group_count > 0),
        qualifiers_per_group INTEGER NOT NULL CHECK(qualifiers_per_group > 0),
        current_group_round INTEGER NOT NULL CHECK(current_group_round > 0),
        total_group_rounds INTEGER NOT NULL CHECK(total_group_rounds > 0),
        current_knockout_round INTEGER, total_knockout_rounds INTEGER, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tournament_groups (
        event_id TEXT NOT NULL REFERENCES tournaments(event_id) ON DELETE CASCADE,
        group_id TEXT NOT NULL, position INTEGER NOT NULL,
        PRIMARY KEY(event_id, group_id), UNIQUE(event_id, position));
      CREATE TABLE IF NOT EXISTS tournament_group_teams (
        event_id TEXT NOT NULL, group_id TEXT NOT NULL, team_id TEXT NOT NULL, slot INTEGER NOT NULL,
        PRIMARY KEY(event_id, team_id), UNIQUE(event_id, group_id, slot),
        FOREIGN KEY(event_id, group_id) REFERENCES tournament_groups(event_id, group_id) ON DELETE CASCADE,
        FOREIGN KEY(team_id, event_id) REFERENCES teams(id, event_id));
      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES tournaments(event_id) ON DELETE CASCADE,
        stage TEXT NOT NULL CHECK(stage IN ('group','knockout')), group_id TEXT,
        round INTEGER NOT NULL CHECK(round > 0), placement TEXT NOT NULL DEFAULT '',
        team_a_id TEXT NOT NULL, team_b_id TEXT NOT NULL,
        source_a_id TEXT, source_b_id TEXT,
        source_a_outcome TEXT NOT NULL DEFAULT 'winner', source_b_outcome TEXT NOT NULL DEFAULT 'winner',
        score_a INTEGER, score_b INTEGER,
        status TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready','completed')),
        winner_id TEXT, created_at TEXT NOT NULL,
        FOREIGN KEY(team_a_id, event_id) REFERENCES teams(id, event_id),
        FOREIGN KEY(team_b_id, event_id) REFERENCES teams(id, event_id));
      CREATE INDEX IF NOT EXISTS idx_matches_event_stage_round ON matches(event_id, stage, round);`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('赛程数据升级校验失败，原数据已保留');
    db.exec('PRAGMA user_version = 5');
  });
}

export function migrateV5(db) {
  withTransaction(db, () => {
    db.exec(`ALTER TABLE events ADD COLUMN config_json TEXT NOT NULL DEFAULT '{}';
      ALTER TABLE tournaments ADD COLUMN rules_json TEXT NOT NULL DEFAULT '{}';`);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('配置字段升级校验失败，原数据已保留');
    db.exec('PRAGMA user_version = 6');
  });
}

export function migrateV6(db) {
  withTransaction(db, () => {
    db.exec('ALTER TABLE events ADD COLUMN next_team_seq INTEGER NOT NULL DEFAULT 1');
    const update = db.prepare('UPDATE events SET next_team_seq = ? WHERE id = ?');
    for (const event of db.prepare('SELECT id FROM events').all()) {
      let max = 0;
      for (const { code } of db.prepare('SELECT code FROM teams WHERE event_id = ?').all(event.id)) {
        const match = /^T-(\d+)$/.exec(code);
        if (match) max = Math.max(max, Number(match[1]));
      }
      update.run(max + 1, event.id);
    }
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('队伍编号序列升级校验失败，原数据已保留');
    db.exec('PRAGMA user_version = 7');
  });
}
