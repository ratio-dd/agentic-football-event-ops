import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, seedResources } from '../helpers.js';

test('staff competition API runs qualification, group stage and knockout; participant sees schedule', async t => {
  const h = await harness(t); seedResources(h.db, 4);
  const staff = h.client(), users = [], byTeam = new Map(); await staff.staff();
  for (let index = 0; index < 4; index += 1) {
    const client = h.client(), login = await client.login(`c${index}@example.test`);
    users.push(client); byTeam.set(login.data.team.id, client);
    assert.equal((await staff.call(`/api/admin/teams/${login.data.team.id}/qualification`, { qualified: true })).status, 200);
  }
  assert.equal((await staff.call('/api/admin/competition/freeze', {})).status, 200);
  assert.equal((await staff.call('/api/admin/competition/generate', {})).status, 200);
  let state = (await staff.call('/api/admin/state')).data.competition;
  assert.equal(state.tournament.status, 'group'); assert.equal(state.tournament.groupCount, 1); assert.equal(state.tournament.totalGroupRounds, 3);
  for (let round = 1; round <= 3; round += 1) {
    const matches = state.tournament.matches.filter(match => match.stage === 'group' && match.round === round);
    assert.equal(matches.length, 2);
    for (const match of matches) {
      const saved = await staff.call(`/api/admin/competition/matches/${match.id}/result`, { scoreA: 1, scoreB: 0 });
      assert.equal(saved.status, 200);
    }
    state = (await staff.call('/api/admin/state')).data.competition;
    if (round < 3) {
      assert.equal((await staff.call('/api/admin/competition/advance-group-round', {})).status, 200);
      state = (await staff.call('/api/admin/state')).data.competition;
      assert.equal(state.tournament.currentGroupRound, round + 1);
    }
  }
  assert.equal((await staff.call('/api/admin/competition/knockout', {})).status, 200);
  state = (await staff.call('/api/admin/state')).data.competition;
  const final = state.tournament.knockoutMatches[0];
  assert.equal(final.placement, 'final');
  const me = await byTeam.get(final.teamAId).call('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.competition.qualified, true);
  assert.equal(me.data.competition.tournament.status, 'knockout');
  assert.ok(me.data.competition.tournament.matches.some(match => match.id === final.id));
  assert.equal((await staff.call(`/api/admin/competition/matches/${final.id}/result`, { scoreA: 2, scoreB: 1 })).status, 200);
  assert.equal((await staff.call('/api/admin/competition/advance-knockout-round', {})).status, 409);
  assert.equal((await staff.call('/api/admin/competition/void', { reason: '重排' })).status, 200);
  state = (await staff.call('/api/admin/state')).data.competition;
  assert.equal(state.tournament, null); assert.equal(state.frozenTeamIds.length, 0);
  const user = users[0];
  assert.equal((await user.call('/api/admin/competition/freeze', {})).status, 403);
  assert.equal((await user.call(`/api/admin/competition/matches/${final.id}/result`, { scoreA: 1, scoreB: 0 })).status, 403);
});
