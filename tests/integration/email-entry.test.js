import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { harness, seedResources } from '../helpers.js';
import { createRequestGuard } from '../../src/auth/request-guard.js';

test('Email entry is explicit, sends no OTP and preserves one team/resource per normalized email', async t => {
  const otp = { mode: 'cognito', request() { throw new Error('must not send'); }, verify() { throw new Error('must not verify'); } };
  const h = await harness(t, { emailEntry: true, otp }); seedResources(h.db, 2);
  const a = h.client(), b = h.client();
  assert.equal((await a.call('/api/config')).data.authMode, 'email');
  assert.equal((await a.call('/api/auth/email', { email: 'bad' })).status, 400);
  const first = await a.call('/api/auth/email', { email: ' USER@EXAMPLE.TEST ', teamId: 'forged' });
  const again = await b.call('/api/auth/email', { email: 'user@example.test' });
  assert.equal(first.status, 200); assert.equal(first.data.participant.email, 'user@example.test');
  assert.equal(first.data.team.id, again.data.team.id); assert.equal(first.data.resource.id, again.data.resource.id);
  assert.equal((await a.call('/api/admin/state')).status, 403);
  assert.equal((await a.call('/api/auth/otp/request', { email: 'user@example.test' })).status, 404);
  assert.equal((await a.call('/api/auth/otp/verify', { challengeId: 'fake', code: '123456' })).status, 404);
  assert.equal((await fetch(h.base + '/demo-destination.html')).status, 404);
  assert.equal((await fetch(h.base + '/demo/workshop')).status, 404);
  await a.call('/api/auth/logout', {}); assert.equal((await a.call('/api/me')).status, 401);
  const returned = await a.call('/api/auth/email', { email: 'user@example.test' });
  assert.equal(returned.data.resource.id, first.data.resource.id);
  // This equality also records the accepted limitation: knowing an email is sufficient.
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM participants').get().n, 1);
});

test('OTP mode has no email-only bypass', async t => {
  const h = await harness(t);
  assert.equal((await h.client().call('/api/auth/email', { email: 'bypass@example.test' })).status, 404);
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM participants').get().n, 0);
});

test('20 concurrent email entries each receive an exclusive resource and can return to it', async t => {
  const h = await harness(t, { emailEntry: true, requestGuard: createRequestGuard() }); seedResources(h.db, 20);
  const clients = Array.from({ length: 20 }, () => h.client());
  const results = await Promise.all(clients.map((client, index) => client.call('/api/auth/email', { email: `concurrent-${index}@example.test` })));
  assert.ok(results.every(result => result.status === 200));
  assert.equal(new Set(results.map(result => result.data.team.id)).size, 20);
  assert.equal(new Set(results.map(result => result.data.resource.id)).size, 20);
  const again = await Promise.all(clients.map(client => client.call('/api/me/resource', {})));
  again.forEach((result, index) => assert.equal(result.data.resource.id, results[index].data.resource.id));
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM teams').get().n, 20);
});

test('Public origin and request limits reject wrong origins and stop further login work', async t => {
  const h = await harness(t, { emailEntry: true, publicOrigin: 'https://afc.awscommunity.cn', requestGuard: createRequestGuard({ otpPerIp: 2, adminPerIp: 1 }) });
  // Use native HTTP to exercise the exact Host header a reverse proxy sends.
  const client = { call(path, data, headers = {}) { return new Promise((resolve, reject) => {
    const request = httpRequest(h.base + path, { method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...headers } }, response => {
      const chunks = []; response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, data: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    request.on('error', reject); request.end(data === undefined ? undefined : JSON.stringify(data));
  }); } }, headers = { host: 'afc.awscommunity.cn', origin: 'https://afc.awscommunity.cn' };
  assert.equal((await client.call('/api/config')).status, 403);
  assert.equal((await client.call('/api/auth/email', { email: 'a@example.test' }, { ...headers, origin: 'http://afc.awscommunity.cn' })).status, 403);
  assert.equal((await client.call('/api/auth/email', { email: 'a@example.test' }, headers)).status, 200);
  assert.equal((await client.call('/api/auth/email', { email: 'b@example.test' }, headers)).status, 200);
  assert.equal((await client.call('/api/auth/email', { email: 'c@example.test' }, headers)).status, 429);
  assert.equal(h.db.prepare('SELECT count(*) AS n FROM participants').get().n, 2);
  assert.equal((await client.call('/api/auth/login', { role: 'admin', password: 'wrong' }, headers)).status, 401);
  assert.equal((await client.call('/api/auth/login', { role: 'admin', password: 'staff-test' }, headers)).status, 429);
  assert.equal((await client.call('/healthz')).status, 200);
});
