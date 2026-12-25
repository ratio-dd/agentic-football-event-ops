import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { request as httpRequest } from 'node:http';
import { harness, seedResources } from '../helpers.js';
import { openDatabase } from '../../src/db/sqlite.js';
import { createDemoOtp } from '../../src/auth/otp.js';

test('V08 restarting with file database invalidates sessions but keeps identity, resources and completion', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'afc-restart-')); t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'demo.db'); const db1 = openDatabase(file);
  const first = await harness(t, { db: db1 }); seedResources(db1, 1);
  const user = first.client(), staff = first.client();
  const original = (await user.login('a@example.test')).data; const oldCookie = user.cookie;
  await staff.staff(); await staff.call(`/api/admin/participants/${original.participant.id}/completion`, { completed: true });
  await first.close(); db1.close();
  const db2 = openDatabase(file), second = await harness(t, { db: db2 });
  t.after(async () => { await second.close(); db2.close(); });
  const restored = second.client(oldCookie); assert.equal((await restored.call('/api/me')).status, 401);
  const again = (await restored.login('a@example.test')).data;
  assert.equal(again.participant.id, original.participant.id); assert.equal(again.team.id, original.team.id);
  assert.equal(again.resource.id, original.resource.id); assert.ok(again.participant.completedAt);
});
test('V08 opening legacy database refuses without modifying its file', t => {
  const directory = mkdtempSync(join(tmpdir(), 'afc-legacy-')); t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'old.db'), old = new DatabaseSync(file); old.exec('CREATE TABLE events (id TEXT); INSERT INTO events VALUES (\'preserve\')'); old.close();
  const before = readFileSync(file); assert.throws(() => openDatabase(file), /旧版本/); assert.deepEqual(readFileSync(file), before);
});
test('V10 removed routes and assets are inaccessible; body and same-origin checks remain enforced', async t => {
  const h = await harness(t), staff = h.client(); await staff.staff();
  for (const path of ['/display/extra', '/resource-import.html', '/admin/resources/import']) {
    assert.equal((await fetch(h.base + path)).status, 404, path);
  }
  assert.equal((await fetch(h.base + '/display')).status, 200);
  assert.equal((await fetch(h.base + '/display.html')).status, 200);
  assert.equal((await fetch(h.base + '/display.js')).status, 200);
  assert.equal((await fetch(h.base + '/api/display')).status, 200);
  assert.equal((await staff.call('/api/display', {})).status, 404);
  for (const path of ['/api/auth/register', '/api/admin/teams/merge', '/api/admin/competition/group-stage', '/api/admin/competition/legacy-removed', '/api/admin/resources/r1/assign', '/api/admin/resources/r1/unassign', '/api/teams/one/competition/register']) {
    assert.equal((await staff.call(path, {})).status, 404, path);
  }
  assert.equal((await staff.call('/api/auth/otp/request', { email: 'a@example.test' }, { origin: 'https://unrelated.test' })).status, 403);
  const tooLarge = await staff.call('/api/unknown', { csv: 'x'.repeat(70_000) });
  assert.equal(tooLarge.status, 413);
  assert.match(tooLarge.data.error.message, /请求内容过大/);
  assert.equal((await staff.call('/api/auth/otp/request', [], {})).status, 400);
  assert.equal((await staff.call('/api/auth/otp/request', null)).status, 400);
  assert.equal((await fetch(h.base + '/api/auth/otp/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken' })).status, 400);
  const status = await new Promise((resolve, reject) => {
    const request = httpRequest(h.base + '/', { headers: { host: 'evil.test' } }, response => { response.resume(); resolve(response.statusCode); });
    request.on('error', reject); request.end();
  });
  assert.equal(status, 403);
});
test('V01 demo provider refuses production mode', () => {
  const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
  try { assert.throws(() => createDemoOtp(), /生产环境/); }
  finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
});
