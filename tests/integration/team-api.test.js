import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, seedResources } from '../helpers.js';

test('staff team API merges and splits members with resource inventory updates and participant team view', async t => {
  const h = await harness(t); seedResources(h.db, 3);
  const staff = h.client(), a = h.client(), b = h.client(); await staff.staff();
  const av = await a.login('a@example.test'), bv = await b.login('b@example.test');
  const state = await staff.call('/api/admin/state');
  assert.equal(state.status, 200);
  assert.equal(state.data.teams.length, 2);
  const teamA = state.data.teams.find(team => team.members[0].email === 'a@example.test');
  const teamB = state.data.teams.find(team => team.members[0].email === 'b@example.test');
  assert.equal(teamA.members.length, 1); assert.ok(teamA.resource);
  const moved = await staff.call(`/api/admin/teams/${teamB.id}/move`, { memberIds: [bv.data.participant.id], targetTeamId: teamA.id });
  assert.equal(moved.status, 200);
  assert.equal(moved.data.releasedCode, bv.data.resource.gamePortalCode);
  assert.equal(moved.data.targetTeam.members.length, 2);
  assert.equal(moved.data.targetTeam.resource.id, av.data.resource.id);
  const after = await staff.call('/api/admin/state');
  assert.equal(after.data.teams.length, 1);
  assert.equal(after.data.inventory.assigned, 1);
  assert.equal(after.data.inventory.remaining, 2);
  assert.equal(after.data.teamAudit[0].action, 'team.merge');
  const me = await b.call('/api/me');
  assert.equal(me.data.team.members.length, 2);
  assert.deepEqual(me.data.team.members.map(member => member.email), ['a@example.test', 'b@example.test']);
  assert.equal(me.data.resource.id, av.data.resource.id);
  const split = await staff.call(`/api/admin/teams/${teamA.id}/split`, { memberIds: [bv.data.participant.id] });
  assert.equal(split.status, 200);
  assert.equal(split.data.sourceTeam.members.length, 1);
  assert.equal(split.data.newTeam.members.length, 1);
  assert.ok(split.data.newTeam.resource);
  assert.equal((await staff.call('/api/admin/state')).data.teams.length, 2);
});

test('team mutation endpoints enforce staff role and validation', async t => {
  const h = await harness(t); seedResources(h.db, 3);
  const staff = h.client(), user = h.client(), anonymous = h.client();
  const login = await user.login('a@example.test'); await staff.staff();
  const state = await staff.call('/api/admin/state');
  const teamId = state.data.teams[0].id;
  assert.equal((await anonymous.call(`/api/admin/teams/${teamId}/dissolve`, {})).status, 401);
  assert.equal((await user.call(`/api/admin/teams/${teamId}/dissolve`, {})).status, 403);
  assert.equal((await staff.call(`/api/admin/teams/${teamId}/move`, { memberIds: [login.data.participant.id], targetTeamId: '' })).status, 400);
  assert.equal((await staff.call('/api/admin/teams/missing/move', { memberIds: [login.data.participant.id], targetTeamId: 'other' })).status, 404);
});
