import test from 'node:test';
import assert from 'node:assert/strict';
import { eventId, harness, seedResources } from '../helpers.js';

test('config API updates public templates, theme CSS, public config and feature gates', async t => {
  const h = await harness(t); seedResources(h.db, 2);
  const staff = h.client(), user = h.client(), anonymous = h.client(); await staff.staff();
  const logged = await user.login('config@example.test');
  assert.equal((await anonymous.call('/api/admin/event/config', { brand: { name: 'Nope' } })).status, 401);
  assert.equal((await user.call('/api/admin/event/config', { brand: { name: 'Nope' } })).status, 403);
  const updated = await staff.call('/api/admin/event/config', {
    brand: { name: 'Community Lab' }, labels: { workshop: 'Lab' }, copy: { participantIntro: '欢迎来到 {workshop}。' },
    theme: { primary: '#224466' }, features: { display: false },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.config.brand.name, 'Community Lab');
  assert.equal(updated.data.config.labels.workshop, 'Lab');
  assert.equal(updated.data.config.theme.primary, '#224466');
  const publicConfig = await fetch(h.base + '/api/config');
  assert.equal(publicConfig.status, 200);
  const configData = await publicConfig.json();
  assert.deepEqual(Object.keys(configData.event), ['name']);
  assert.equal(configData.event.name, 'Community Lab');
  assert.equal(JSON.stringify(configData).includes('workshop.example.test'), false);
  assert.equal(JSON.stringify(configData).includes('EVENT-1'), false);
  assert.equal(configData.config.brand.name, 'Community Lab');
  assert.equal(configData.config.labels.workshop, 'Lab');
  assert.equal(configData.config.features.display, false);
  const staffHtml = await (await fetch(h.base + '/staff')).text();
  assert.equal(staffHtml.includes('{{'), false);
  assert.match(staffHtml, /<title>工作人员后台 · Community Lab<\/title>/);
  const css = await (await fetch(h.base + '/theme.css')).text();
  assert.match(css, /--event-primary:#224466/);
  const html = await (await fetch(h.base + '/')).text();
  assert.match(html, /Community Lab/);
  assert.match(html, /欢迎来到 Lab/);
  assert.match(html, /<title>我的活动资源 · Community Lab<\/title>/);
  assert.equal(html.includes('{{'), false);
  assert.equal((await fetch(h.base + '/display')).status, 404);
  assert.equal((await fetch(h.base + '/api/display')).status, 404);

  await staff.call('/api/admin/event/config', { features: { display: true, competition: false } });
  assert.equal((await fetch(h.base + '/display')).status, 200);
  assert.equal((await staff.call(`/api/admin/teams/${logged.data.team.id}/qualification`, { qualified: true })).status, 409);
  assert.equal((await user.call('/api/me')).data.competition.qualified, false);
  await staff.call('/api/admin/event/config', { features: { competition: true, teamGrouping: false } });
  assert.equal((await staff.call(`/api/admin/teams/${logged.data.team.id}/move`, { memberIds: [logged.data.participant.id], targetTeamId: 'other' })).status, 409);
  assert.equal((await staff.call('/api/admin/event/config', { theme: { primary: 'not-a-color' } })).status, 400);
});

test('unified event settings updates config and resources atomically through one read model', async t => {
  const h = await harness(t);
  const staff = h.client(); await staff.staff();
  const initial = await staff.call('/api/admin/state');
  assert.deepEqual(Object.keys(initial.data.settings).sort(), ['config', 'resources']);
  assert.equal('event' in initial.data, false);
  assert.equal('config' in initial.data, false);
  const resources = initial.data.settings.resources;
  assert.equal(resources.workshops[0].label, 'Workshop 1');
  const updated = await staff.call('/api/admin/event/settings', {
    config: { brand: { name: 'Unified Lab' }, labels: { workshop: 'Lab' }, features: { tutorial: false } },
    resources: { ...resources, gamePortalUrl: 'https://portal.example.test/next' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.settings.config.brand.name, 'Unified Lab');
  assert.equal(updated.data.settings.config.features.tutorial, false);
  assert.equal(updated.data.settings.resources.gamePortalUrl, 'https://portal.example.test/next');
  assert.equal(updated.data.settings.resources.workshops[0].label, 'Lab 1');
  const rolledBack = await staff.call('/api/admin/event/settings', {
    config: { brand: { name: 'Should Roll Back' } },
    resources: { ...resources, gamePortalUrl: 'javascript:alert(1)' },
  });
  assert.equal(rolledBack.status, 400);
  const after = (await staff.call('/api/admin/state')).data.settings;
  assert.equal(after.config.brand.name, 'Unified Lab');
  assert.equal(after.config.labels.workshop, 'Lab');
  assert.equal(after.resources.gamePortalUrl, 'https://portal.example.test/next');
  const legacy = await staff.call('/api/admin/event', { ...resources, gamePortalUrl: 'https://portal.example.test/legacy' });
  assert.equal(legacy.status, 200);
  assert.equal(legacy.data.event.gamePortalUrl, 'https://portal.example.test/legacy');
  assert.equal((await staff.call('/api/admin/event/settings', { unknown: true })).status, 400);
});

test('corrupt event config is explicit and staff can reset it through the admin API', async t => {
  const h = await harness(t);
  const staff = h.client(); await staff.staff();
  h.db.prepare('UPDATE events SET config_json = ? WHERE id = ?').run('{bad json', eventId);
  const broken = await h.client().call('/api/config');
  assert.equal(broken.status, 500);
  assert.equal(broken.data.error.code, 'EVENT_CONFIG_CORRUPT');
  const reset = await staff.call('/api/admin/event/config/reset', {});
  assert.equal(reset.status, 200);
  assert.equal(reset.data.config.brand.name, 'Agentic Football');
  const recovered = await h.client().call('/api/config');
  assert.equal(recovered.status, 200);
  assert.equal(recovered.data.event.name, 'Agentic Football');
});
