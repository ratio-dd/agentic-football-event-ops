import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../src/db/sqlite.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { claimResource } from '../../src/domain/resource.js';
import { dissolveTeam, moveTeamMembers, recentTeamAudit, splitTeamMembers, teamView } from '../../src/domain/team.js';
import { setQualification } from '../../src/domain/competition.js';
import { eventId, seedResources } from '../helpers.js';

function fixture(t, stock = 5) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  seedResources(db, stock);
  return db;
}
function join(db, email) {
  const participant = ensureParticipant(db, { eventId, email });
  return { participant, teamId: participant.teamId, resource: claimResource(db, eventId, participant.teamId) };
}
function teamCount(db) { return db.prepare('SELECT count(*) AS n FROM teams WHERE event_id = ?').get(eventId).n; }

test('merging two claimed teams keeps target resource and releases source Team Code to inventory', t => {
  const db = fixture(t), a = join(db, 'a@example.test'), b = join(db, 'b@example.test');
  const result = moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId });
  assert.equal(result.sourceTeam, null);
  assert.equal(result.releasedCode, b.resource.gamePortalCode);
  assert.equal(result.targetClaimedCode, null);
  assert.equal(result.targetTeam.members.length, 2);
  assert.equal(result.targetTeam.resource.id, a.resource.id);
  assert.equal(result.targetTeam.resource.gamePortalCode, a.resource.gamePortalCode);
  assert.equal(teamCount(db), 1);
  assert.equal(db.prepare('SELECT team_id AS teamId FROM resources WHERE id = ?').get(b.resource.id).teamId, null);
  assert.equal(db.prepare('SELECT team_id AS teamId FROM participants WHERE id = ?').get(b.participant.id).teamId, a.teamId);
  const audit = recentTeamAudit(db, eventId);
  assert.equal(audit[0].action, 'team.merge');
  assert.match(audit[0].detail, /释放回库存/);
});

test('moving part of a team keeps source resource and moves member to target resource', t => {
  const db = fixture(t), a = join(db, 'a@example.test'), b = join(db, 'b@example.test'), c = join(db, 'c@example.test');
  moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId });
  const result = moveTeamMembers(db, eventId, a.teamId, { memberIds: [b.participant.id], targetTeamId: c.teamId });
  assert.ok(result.sourceTeam);
  assert.equal(result.sourceTeam.members.length, 1);
  assert.equal(result.sourceTeam.resource.id, a.resource.id);
  assert.equal(result.releasedCode, null);
  assert.equal(result.targetTeam.members.length, 2);
  assert.equal(result.targetTeam.resource.id, c.resource.id);
  assert.equal(teamCount(db), 2);
  assert.equal(recentTeamAudit(db, eventId)[0].action, 'team.member.move');
});

test('merging into a team without resource releases source code then reallocates it to target', t => {
  const db = fixture(t, 2), a = join(db, 'a@example.test'), b = join(db, 'b@example.test'), c = join(db, 'c@example.test');
  assert.equal(c.resource, null);
  const result = moveTeamMembers(db, eventId, a.teamId, { memberIds: [a.participant.id], targetTeamId: c.teamId });
  assert.equal(result.releasedCode, a.resource.gamePortalCode);
  assert.equal(result.targetClaimedCode, a.resource.gamePortalCode);
  assert.equal(result.targetTeam.resource.id, a.resource.id);
  assert.equal(teamCount(db), 2);
});

test('splitting selected members creates a new team that claims from inventory and keeps source resource', t => {
  const db = fixture(t, 3), a = join(db, 'a@example.test'), b = join(db, 'b@example.test');
  moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId });
  const result = splitTeamMembers(db, eventId, a.teamId, { memberIds: [b.participant.id] });
  assert.equal(result.sourceTeam.members.length, 1);
  assert.equal(result.sourceTeam.resource.id, a.resource.id);
  assert.equal(result.newTeam.members.length, 1);
  assert.ok(result.newTeam.resource);
  assert.equal(result.claimedCode, result.newTeam.resource.gamePortalCode);
  assert.equal(teamCount(db), 2);
  assert.equal(recentTeamAudit(db, eventId)[0].action, 'team.split');
});

test('dissolving a multi-member team leaves one member with original resource and claims for solo teams', t => {
  const db = fixture(t, 4), a = join(db, 'a@example.test'), b = join(db, 'b@example.test'), c = join(db, 'c@example.test');
  moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId });
  moveTeamMembers(db, eventId, c.teamId, { memberIds: [c.participant.id], targetTeamId: a.teamId });
  const result = dissolveTeam(db, eventId, a.teamId);
  assert.equal(result.keptTeam.members.length, 1);
  assert.equal(result.keptTeam.resource.id, a.resource.id);
  assert.equal(result.newTeams.length, 2);
  assert.equal(result.claimedCount, 2);
  assert.ok(result.newTeams.every(team => team.members.length === 1 && team.resource));
  assert.equal(teamCount(db), 3);
  assert.equal(recentTeamAudit(db, eventId)[0].action, 'team.dissolve');
});

test('team codes are never reused after a team is emptied', t => {
  const db = fixture(t), a = join(db, 'a@example.test'), b = join(db, 'b@example.test');
  const bCode = teamView(db, eventId, b.teamId).code;
  assert.equal(teamView(db, eventId, a.teamId).code, 'T-001');
  assert.equal(bCode, 'T-002');
  moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId });
  const c = join(db, 'c@example.test');
  assert.equal(teamView(db, eventId, c.teamId).code, 'T-003');
  assert.notEqual(teamView(db, eventId, c.teamId).code, bCode);
});

test('cannot silently drop qualification by moving every member out of a confirmed team', t => {
  const db = fixture(t), a = join(db, 'a@example.test'), b = join(db, 'b@example.test');
  setQualification(db, eventId, a.teamId, true);
  assert.throws(() => moveTeamMembers(db, eventId, a.teamId, { memberIds: [a.participant.id], targetTeamId: b.teamId }), /已确认参赛/);
  assert.ok(teamView(db, eventId, a.teamId));
  assert.ok(teamView(db, eventId, a.teamId).qualifiedAt);
  setQualification(db, eventId, a.teamId, false);
  moveTeamMembers(db, eventId, a.teamId, { memberIds: [a.participant.id], targetTeamId: b.teamId });
  assert.equal(teamView(db, eventId, a.teamId), null);
});

test('team operations reject invalid membership and roll back atomically on failure', t => {
  const db = fixture(t), a = join(db, 'a@example.test'), b = join(db, 'b@example.test'), c = join(db, 'c@example.test');
  assert.throws(() => moveTeamMembers(db, eventId, a.teamId, { memberIds: [a.participant.id], targetTeamId: a.teamId }), /不能与原队伍相同/);
  assert.throws(() => moveTeamMembers(db, eventId, a.teamId, { memberIds: [b.participant.id], targetTeamId: c.teamId }), /不在该队伍/);
  assert.throws(() => moveTeamMembers(db, eventId, a.teamId, { memberIds: [], targetTeamId: c.teamId }), /至少选择一名/);
  assert.throws(() => splitTeamMembers(db, eventId, a.teamId, { memberIds: [a.participant.id] }), /至少保留 1 名/);
  assert.throws(() => dissolveTeam(db, eventId, a.teamId), /单人队伍无需拆分/);
  db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'injected'); END;");
  assert.throws(() => moveTeamMembers(db, eventId, b.teamId, { memberIds: [b.participant.id], targetTeamId: a.teamId }), /injected/);
  assert.equal(teamView(db, eventId, b.teamId).members.length, 1);
  assert.equal(teamView(db, eventId, a.teamId).members.length, 1);
  assert.equal(teamView(db, eventId, b.teamId).resource.id, b.resource.id);
  assert.equal(teamView(db, eventId, a.teamId).resource.id, a.resource.id);
});
