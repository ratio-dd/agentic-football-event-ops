import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../../src/db/sqlite.js';
import { seedEvent } from '../../src/db/seed.js';

export function databasePath() {
  return process.env.E2E_DATABASE_PATH || join(tmpdir(), 'afc-e2e.db');
}

export function resetDatabase() {
  const db = openDatabase(databasePath());
  db.exec('PRAGMA foreign_keys = OFF');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  db.exec('BEGIN IMMEDIATE');
  for (const { name } of tables) db.exec(`DELETE FROM "${name.replaceAll('"', '""')}"`);
  db.exec('COMMIT');
  db.exec('PRAGMA foreign_keys = ON');
  seedEvent(db, { name: 'Agentic Football', tutorialUrl: '' });
  db.close();
}

export function removeDatabase() {
  for (const suffix of ['', '-wal', '-shm']) rmSync(databasePath() + suffix, { force: true });
}
