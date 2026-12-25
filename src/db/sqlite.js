import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateV1, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6 } from './migrate.js';
import { seedEvent } from './seed.js';

const directory = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(resolve(directory, 'schema.sql'), 'utf8');
const defaultDatabasePath = resolve(directory, '../../.local-data/minimal.db');

export function openDatabase(filename = process.env.DATABASE_PATH || defaultDatabasePath, eventConfig = {}) {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    const existing = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (existing.length && ![1, 2, 3, 4, 5, 6, 7].includes(version)) {
      throw new Error('该数据库属于旧版本。请使用独立的最简版数据库；原数据未迁移或清理。');
    }
    if (existing.length && version === 1) migrateV1(db);
    if (existing.length && [1, 2].includes(version)) migrateV2(db);
    if (existing.length && [1, 2, 3].includes(version)) migrateV3(db);
    if (existing.length && [1, 2, 3, 4].includes(version)) migrateV4(db);
    if (existing.length && [1, 2, 3, 4, 5].includes(version)) migrateV5(db);
    if (existing.length && [1, 2, 3, 4, 5, 6].includes(version)) migrateV6(db);
    db.exec(schema);
    seedEvent(db, eventConfig);
    return db;
  } catch (error) { db.close(); throw error; }
}
