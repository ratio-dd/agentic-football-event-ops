import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, header, row, seedResources, eventId } from '../helpers.js';
import { createSessionStore } from '../../src/auth/session.js';
import { importResourcesCsv } from '../../src/domain/resource.js';

test('V01/V02 OTP verification is the only participant entry and ignores forged request identity', async t => {
  const h = await harness(t); seedResources(h.db, 2); const user = h.client();
  const requested = await user.call('/api/auth/otp/request', { email: ' A@Example.Test ' });
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM participants').get().n, 0);
  assert.equal((await user.call('/api/me')).status, 401);
  assert.equal((await user.call('/api/auth/otp/verify', { challengeId: requested.data.challengeId, code: '000000' })).status, 401);
  const logged = await user.call('/api/auth/otp/verify', { challengeId: requested.data.challengeId, code: requested.data.demoCode, email: 'victim@example.test', eventId: 'other' });
  assert.equal(logged.status, 200); assert.equal(logged.data.participant.email, 'a@example.test');
  assert.ok(logged.headers.get('set-cookie').includes('HttpOnly')); assert.ok(logged.headers.get('set-cookie').includes('SameSite=Lax'));
  const another = h.client(); const same = await another.login('a@example.test');
  assert.equal(same.data.participant.id, logged.data.participant.id); assert.equal(same.data.resource.id, logged.data.resource.id);
  const results = await Promise.all([user.call('/api/me/resource', {}), another.call('/api/me/resource', {})]);
  assert.equal(results[0].data.resource.id, results[1].data.resource.id);
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM teams').get().n, 1);
  assert.equal((await user.call('/api/auth/otp/verify', { challengeId: requested.data.challengeId, code: requested.data.demoCode })).status, 401);
});
test('V03 two users race for last resource; waiting user recovers after import, GET stays read-only', async t => {
  const h = await harness(t), a = h.client(), b = h.client();
  const [av, bv] = await Promise.all([a.login('a@example.test'), b.login('b@example.test')]);
  assert.equal(av.data.resource, null); assert.equal(bv.data.resource, null);
  seedResources(h.db, 1);
  assert.equal((await a.call('/api/me')).data.resource, null);
  const [ac, bc] = await Promise.all([a.call('/api/me/resource', {}), b.call('/api/me/resource', {})]);
  assert.equal([ac, bc].filter(x => x.data.resource).length, 1);
  const waiting = ac.data.resource ? b : a, before = ac.data.resource ? bv : av;
  importResourcesCsv(h.db, eventId, header + '\n' + row('new'));
  const after = await waiting.call('/api/me/resource', {});
  assert.ok(after.data.resource); assert.equal(after.data.team.id, before.data.team.id);
  assert.notEqual((await a.call('/api/me')).data.resource.id, (await b.call('/api/me')).data.resource.id);
});
test('V03 failed allocation during login preserves session and existing Team for retry', async t => {
  const h = await harness(t); seedResources(h.db, 1); const user = h.client();
  h.db.exec("CREATE TRIGGER fail_claim BEFORE UPDATE ON resources BEGIN SELECT RAISE(ABORT, 'injected'); END;");
  const login = await user.login('a@example.test'); assert.equal(login.status, 503);
  const before = await user.call('/api/me'); assert.equal(before.status, 200); assert.equal(before.data.resource, null);
  h.db.exec('DROP TRIGGER fail_claim'); const after = await user.call('/api/me/resource', {});
  assert.equal(after.data.team.id, before.data.team.id); assert.ok(after.data.resource);
});
test('V04 identities cannot read other resources or use staff operations, sessions expire and logout revokes', async t => {
  let time = 0; const sessions = createSessionStore({ now: () => time, ttlMs: 1000, secure: true });
  const h = await harness(t, { sessions }); seedResources(h.db, 2);
  const anonymous = h.client(), a = h.client(), b = h.client(), staff = h.client();
  const av = await a.login('a@example.test'), bv = await b.login('b@example.test');
  assert.ok(av.headers.get('set-cookie').includes('Secure'));
  for (const client of [anonymous, a]) {
    assert.equal((await client.call('/api/admin/state')).status, client === anonymous ? 401 : 403);
    assert.equal((await client.call('/api/admin/resources/import', { csv: header + '\n' + row('evil') })).status, client === anonymous ? 401 : 403);
    assert.equal((await client.call(`/api/admin/participants/${bv.data.participant.id}/completion`, { completed: true })).status, client === anonymous ? 401 : 403);
  }
  assert.equal((await anonymous.call('/api/me/resource', {})).status, 401);
  assert.equal((await a.call(`/api/me?participantId=${bv.data.participant.id}`)).data.participant.id, av.data.participant.id);
  assert.equal((await a.call('/api/me/resource', { teamId: bv.data.team.id, email: 'b@example.test' })).data.resource.id, av.data.resource.id);
  await staff.staff(); assert.equal((await staff.call('/api/me/resource', {})).status, 403);
  assert.equal((await a.call('/api/auth/logout', {})).status, 204);
  assert.equal((await a.call('/api/me')).status, 401);
  time = 1001; assert.equal((await b.call('/api/me')).status, 401); assert.equal((await staff.call('/api/admin/state')).status, 401);
});
test('V06/V07 staff import and completion persist and require explicit boolean', async t => {
  const h = await harness(t), staff = h.client(), user = h.client(); await staff.staff();
  const logged = await user.login('a@example.test'), id = logged.data.participant.id;
  assert.equal((await staff.call(`/api/admin/participants/${id}/completion`, { completed: true })).status, 409);
  const imported = await staff.call('/api/admin/resources/import', { csv: header + '\n' + row() }); assert.equal(imported.data.added, 1);
  await user.call('/api/me/resource', {});
  assert.equal((await staff.call(`/api/admin/participants/${id}/completion`, { completed: 'true' })).status, 400);
  const complete = await staff.call(`/api/admin/participants/${id}/completion`, { completed: true });
  assert.equal((await staff.call(`/api/admin/participants/${id}/completion`, { completed: true })).data.participant.completedAt, complete.data.participant.completedAt);
  assert.ok((await staff.call('/api/admin/state')).data.participants[0].completedAt);
  await staff.call(`/api/admin/participants/${id}/completion`, { completed: false });
  assert.equal((await staff.call('/api/admin/state')).data.participants[0].completedAt, null);
});
