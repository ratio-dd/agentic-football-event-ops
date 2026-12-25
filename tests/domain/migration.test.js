import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openDatabase } from '../../src/db/sqlite.js';
import { DEFAULT_EVENT_ID as eventId } from '../../src/db/seed.js';
import { resourceForTeam } from '../../src/domain/resource.js';
function oldDatabase(t, resources = true) {
  const directory = mkdtempSync(join(tmpdir(), 'afc-v1-')); t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'minimal.db'), db = new DatabaseSync(file);
  db.exec(readFileSync(new URL('../fixtures/minimal-v1.sql', import.meta.url), 'utf8'));
  db.prepare('INSERT INTO events VALUES (?,?,?,?)').run(eventId, 'Activity', '', 'then');
  db.prepare('INSERT INTO teams VALUES (?,?,?,?)').run('team-existing', eventId, 'SOLO-EXISTING', 'then');
  db.prepare('INSERT INTO participants VALUES (?,?,?,?,?,?)').run('participant-existing', eventId, 'team-existing', 'owner@example.test', resources ? 'completed' : null, 'then');
  if (resources) db.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?,?,?,?,?)').run('resource-existing', eventId, 'Old label', 'https://workshop.test/', 'EVENT', 'https://portal.test/', 'TEAM-A', 'team-existing', 'then', 'then');
  db.close(); return file;
}
test('v1 migration preserves participant, Team, resource and completion while extracting common configuration', t => {
  const file = oldDatabase(t); let db = openDatabase(file);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 7);
  assert.equal(db.prepare('SELECT next_team_seq FROM events WHERE id = ?').get(eventId).next_team_seq, 1);
  assert.equal(db.prepare('SELECT completed_at FROM participants').get().completed_at, 'completed');
  const resource = resourceForTeam(db, eventId, 'team-existing');
  assert.equal(resource.id, 'resource-existing'); assert.equal(resource.gamePortalCode, 'TEAM-A'); assert.equal(resource.workshopCode, 'EVENT');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0); db.close();
  db = openDatabase(file); assert.deepEqual(resourceForTeam(db, eventId, 'team-existing'), resource); db.close();
});
test('v1 empty resource inventory upgrades without dropping an existing participant', t => {
  const file = oldDatabase(t, false), db = openDatabase(file); t.after(() => db.close());
  assert.equal(db.prepare('SELECT id FROM participants').get().id, 'participant-existing');
  assert.equal(db.prepare('SELECT count(*) n FROM resources').get().n, 0);
  assert.equal(db.prepare('SELECT url FROM workshops').get().url, '');
});
test('Conflicting legacy entry configurations refuse migration without partial changes', t => {
  const file = oldDatabase(t), old = new DatabaseSync(file);
  old.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?,?,?,?,?)').run('other', eventId, '', 'https://different.test/', 'OTHER', 'https://portal.test/', 'TEAM-B', null, null, 'then'); old.close();
  assert.throws(() => openDatabase(file), /不同公共入口/);
  const db = new DatabaseSync(file); t.after(() => db.close());
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM resources').get().n, 2);
  assert.ok(db.prepare('PRAGMA table_info(resources)').all().some(c => c.name === 'label'));
  assert.ok(!db.prepare('PRAGMA table_info(events)').all().some(c => c.name === 'workshop_url'));
});

test('v2 migration binds claimed and spare codes to the original entry and survives restart', t => {
  const directory = mkdtempSync(join(tmpdir(), 'afc-v2-')); t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'minimal.db'); let db = new DatabaseSync(file);
  db.exec(readFileSync(new URL('../fixtures/minimal-v2.sql', import.meta.url), 'utf8'));
  db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?,?)').run(eventId, 'Activity', '', 'https://old.test/', 'OLD', 'https://portal.test/', 'then');
  db.prepare('INSERT INTO teams VALUES (?,?,?,?)').run('t', eventId, 'SOLO-T', 'then');
  db.prepare('INSERT INTO participants VALUES (?,?,?,?,?,?)').run('p', eventId, 't', 'owner@example.test', 'completed', 'then');
  db.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?)').run('r1', eventId, 'A', 't', 'then', 'then');
  db.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?)').run('r2', eventId, 'B', null, null, 'then'); db.close();
  db = openDatabase(file);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 7);
  assert.equal(db.prepare('SELECT count(DISTINCT workshop_id) n FROM resources').get().n, 1);
  const claimed = resourceForTeam(db, eventId, 't');
  assert.equal(claimed.workshopUrl, 'https://old.test/'); assert.equal(claimed.workshopCode, 'OLD'); assert.equal(claimed.id, 'r1');
  assert.equal(db.prepare('SELECT completed_at FROM participants').get().completed_at, 'completed');
  assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok'); assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  db.close(); db = openDatabase(file); assert.deepEqual(resourceForTeam(db, eventId, 't'), claimed); db.close();
});

test('v3 migration keeps participant and resource data while allowing a shared Team', t => {
  const file = oldDatabase(t), db = openDatabase(file);
  t.after(() => db.close());
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 7);
  db.prepare('INSERT INTO participants (id,event_id,team_id,email,created_at) VALUES (?,?,?,?,?)').run('participant-second', eventId, 'team-existing', 'second@example.test', 'then');
  assert.equal(db.prepare('SELECT count(*) n FROM participants WHERE team_id = ?').get('team-existing').n, 2);
  assert.equal(db.prepare('SELECT id FROM participants WHERE id = ?').get('participant-existing').id, 'participant-existing');
  assert.equal(db.prepare('SELECT game_portal_code FROM resources WHERE id = ?').get('resource-existing').game_portal_code, 'TEAM-A');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});
