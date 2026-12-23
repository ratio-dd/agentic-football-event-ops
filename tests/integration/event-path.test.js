import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, eventId } from '../helpers.js';
import { readConfig } from '../../src/config.js';
const basePath = '/2026-autumn-events';
test('Activity path routes pages, assets, template and APIs; staff configuration is protected', async t => {
  const h = await harness(t, { emailEntry: true, basePath, unconfigured: true });
  for (const [path, target] of [['/', basePath], ['/admin', basePath + '/staff'], ['/staff', basePath + '/staff'], [basePath + '/', basePath], [basePath + '/admin', basePath + '/staff']]) {
    const r = await fetch(h.base + path, { redirect: 'manual' }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), target);
  }
  const page = await (await fetch(h.base + basePath)).text();
  assert.match(page, /content="\/2026-autumn-events"/); assert.match(page, /href="\/2026-autumn-events\/styles.css"/);
  assert.equal((await fetch(h.base + basePath + '/staff')).status, 200);
  assert.equal(await (await fetch(h.base + basePath + '/resource-template.csv')).text(), 'workshop_url,team_code\n');
  for (const p of ['/api/config', '/styles.css', '/2026-autumn-events-other/api/config']) assert.equal((await fetch(h.base + p)).status, 404);
  assert.equal((await fetch(h.base + '/healthz')).status, 200);
  const user = h.client(), staff = h.client();
  const login = await user.call(basePath + '/api/auth/email', { email: 'owner@example.test' });
  assert.equal(login.status, 200); assert.ok(login.headers.get('set-cookie').includes('Path=' + basePath));
  const config = { workshops: [{ id: eventId + ':workshop-1', workshopUrl: 'https://workshop.test/', workshopCode: 'EVENT' }], gamePortalUrl: 'https://portal.test/' };
  assert.equal((await user.call(basePath + '/api/admin/event', config)).status, 403);
  assert.equal((await staff.call(basePath + '/api/admin/event', config)).status, 401);
  assert.equal((await staff.call(basePath + '/api/auth/login', { role: 'admin', password: 'staff-test' })).status, 200);
  assert.equal((await staff.call(basePath + '/api/admin/event', config)).status, 200);
  assert.equal((await staff.call(basePath + '/api/admin/event', { ...config, workshops: [{ ...config.workshops[0], workshopUrl: '' }] })).status, 400);
  assert.equal((await staff.call(basePath + '/api/admin/resources/import', { csv: 'workshop_url,team_code\nhttps://workshop.test/,A\nhttps://workshop.test/,A' })).data.skipped, 1);
  assert.equal((await user.call(basePath + '/api/me/resource', {})).data.resource.gamePortalCode, 'A');
  assert.deepEqual((await staff.call(basePath + '/api/admin/state')).data.inventory, { total: 1, assigned: 1, remaining: 0 });
  assert.equal(h.db.prepare('SELECT code FROM workshops WHERE event_id=?').get(eventId).code, 'EVENT');
});
test('Configured base path rejects ambiguous or unsafe segments', () => {
  for (const base of ['/../event', '/event/', '//event', '/event?x', '/event"', 'event']) assert.throws(() => readConfig({ AUTH_MODE: 'email', ADMIN_PASSWORD: 'test', APP_BASE_PATH: base }), /APP_BASE_PATH/);
});
