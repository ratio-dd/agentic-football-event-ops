import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../src/db/sqlite.js';
import { ensureParticipant, setCompletion } from '../../src/domain/participant.js';
import { claimResource } from '../../src/domain/resource.js';
import { eventId, seedResources } from '../helpers.js';
function fixture(t) { const db = openDatabase(':memory:'); t.after(() => db.close()); return db; }

test('V02 normalized identity creates exactly one participant and one team', t => {
  const db = fixture(t);
  const a = ensureParticipant(db, { eventId, email: ' Lin@Example.Test ' });
  const b = ensureParticipant(db, { eventId, email: 'lin@example.test' });
  assert.equal(a.id, b.id); assert.equal(a.teamId, b.teamId);
  assert.equal(db.prepare('SELECT count(*) AS n FROM teams').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM resources').get().n, 0);
  assert.throws(() => ensureParticipant(db, { eventId, email: 'not-email' }), /有效/);
});
test('V02 failed participant insert rolls back automatic team creation', t => {
  const db = fixture(t);
  db.exec("CREATE TRIGGER fail_participant BEFORE INSERT ON participants BEGIN SELECT RAISE(ABORT, 'injected'); END;");
  assert.throws(() => ensureParticipant(db, { eventId, email: 'a@example.test' }), /injected/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM teams').get().n, 0);
});
test('V02 database allows shared team members and rejects cross-event associations', t => {
  const db = fixture(t);
  const p = ensureParticipant(db, { eventId, email: 'a@example.test' });
  db.prepare('INSERT INTO participants (id,event_id,team_id,email,created_at) VALUES (?,?,?,?,?)').run('p2', eventId, p.teamId, 'b@example.test', 'now');
  assert.equal(db.prepare('SELECT count(*) n FROM participants WHERE team_id = ?').get(p.teamId).n, 2);
  db.prepare('INSERT INTO events (id,name,tutorial_url,created_at) VALUES (?,?,?,?)').run('other', 'Other', '', 'now');
  db.prepare('INSERT INTO teams (id, event_id, code, created_at) VALUES (?,?,?,?)').run('t-other', 'other', 'OTHER', 'now');
  assert.throws(() => db.prepare('UPDATE participants SET team_id = ? WHERE id = ?').run('t-other', p.id), /FOREIGN KEY/);
  seedResources(db, 1);
  assert.throws(() => db.prepare('UPDATE resources SET team_id=?,assigned_at=? WHERE game_portal_code=?').run('t-other', 'now', 'TEAM-r1'), /FOREIGN KEY/);
  assert.throws(() => db.prepare('UPDATE resources SET team_id=? WHERE game_portal_code=?').run(p.teamId, 'TEAM-r1'), /CHECK/);
});
test('V07 completion requires a resource, is idempotent, and can be undone', t => {
  const db = fixture(t), p = ensureParticipant(db, { eventId, email: 'a@example.test' });
  assert.throws(() => setCompletion(db, eventId, p.id, true), /领取资源/);
  seedResources(db, 1); const resource = claimResource(db, eventId, p.teamId);
  const completed = setCompletion(db, eventId, p.id, true);
  assert.ok(completed.completedAt);
  assert.equal(setCompletion(db, eventId, p.id, true).completedAt, completed.completedAt);
  assert.equal(setCompletion(db, eventId, p.id, false).completedAt, null);
  assert.equal(claimResource(db, eventId, p.teamId).id, resource.id);
  assert.throws(() => setCompletion(db, eventId, p.id, 'true'), /明确/);
  assert.throws(() => setCompletion(db, 'other', p.id, true), /未找到/);
});
