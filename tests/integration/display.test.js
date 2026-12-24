import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, seedResources } from '../helpers.js';

test('public display exposes only event and tournament read model without staff controls or participant data', async t => {
  const h = await harness(t); seedResources(h.db, 4);
  const before = await fetch(h.base + '/api/display');
  assert.equal(before.status, 200);
  const empty = await before.json();
  assert.equal(empty.tournament, null);
  assert.ok(empty.event.name.length > 0);
  const staff = h.client(); await staff.staff();
  for (let index = 0; index < 4; index += 1) {
    const user = h.client(), login = await user.login(`display${index}@example.test`);
    assert.equal((await staff.call(`/api/admin/teams/${login.data.team.id}/qualification`, { qualified: true })).status, 200);
  }
  await staff.call('/api/admin/competition/freeze', {});
  await staff.call('/api/admin/competition/generate', {});
  const response = await fetch(h.base + '/api/display');
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.tournament.status, 'group');
  assert.equal(data.tournament.groups.length, 1);
  assert.equal(data.tournament.groups[0].standings.length, 4);
  assert.equal(data.tournament.matches.length, 6);
  const serialized = JSON.stringify(data);
  for (const email of ['display0@example.test', 'display1@example.test', 'display2@example.test', 'display3@example.test']) assert.equal(serialized.includes(email), false);
  assert.equal(serialized.includes('TEAM-'), false);
  assert.equal(serialized.includes('/demo/'), false);
  assert.equal('authMode' in data || 'participants' in data, false);
});
