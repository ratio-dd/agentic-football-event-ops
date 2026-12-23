import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../../src/db/sqlite.js';
import { eventView, updateEventResources } from '../../src/domain/event.js';
import { importResourcesCsv, claimResource, resourceInventory } from '../../src/domain/resource.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { seedEvent } from '../../src/db/seed.js';
import { eventId, configureEvent, csvFor } from '../helpers.js';
function fixture(t) {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  const first = configureEvent(db);
  const input = { ...first, workshops: [...first.workshops, { id: randomUUID(), workshopUrl: 'https://workshop-b.test/?code=B', workshopCode: '' }] };
  const event = updateEventResources(db, eventId, input);
  return { db, event, a: event.workshops[0].id, b: event.workshops[1].id, input };
}
test('Each code keeps its Workshop while many codes share an entry; updates affect only that entry', t => {
  const { db, event, a, b } = fixture(t);
  importResourcesCsv(db, eventId, csvFor(['A1','A2'])); importResourcesCsv(db, eventId, csvFor(['B1'],'https://workshop-b.test/?code=B'));
  const people = [1, 2, 3].map(i => ensureParticipant(db, { eventId, email: `p${i}@example.test` }));
  const resources = people.map(p => claimResource(db, eventId, p.teamId));
  assert.deepEqual(resources.map(r => r.workshopId), [a, a, b]);
  assert.deepEqual(resources.map(r => r.gamePortalCode), ['A1', 'A2', 'B1']);
  assert.equal(resources[0].workshopUrl, resources[1].workshopUrl); assert.equal(resources[2].workshopCode, '');
  assert.deepEqual(resourceInventory(db, eventId), { total: 3, assigned: 3, remaining: 0 });
  updateEventResources(db, eventId, { ...event, workshops: event.workshops.map(w => w.id === b ? { ...w, workshopUrl: 'https://updated-b.test/', workshopCode: 'B-NEW' } : w) });
  assert.deepEqual(claimResource(db, eventId, people[0].teamId), resources[0]);
  const changed = claimResource(db, eventId, people[2].teamId);
  assert.equal(changed.id, resources[2].id); assert.equal(changed.workshopId, b); assert.equal(changed.workshopCode, 'B-NEW');
});
test('Wrong-Workshop duplicate rejects the entire import, before and after allocation; new entries roll back on conflict', t => {
  const { db, a, b } = fixture(t);
  importResourcesCsv(db, eventId, csvFor(['A1','A2']));
  assert.throws(() => importResourcesCsv(db, eventId, csvFor(['NEW','A2'],'https://new-workshop.test/')), /第 3 行.*其他 Workshop/);
  assert.equal(resourceInventory(db, eventId).total, 2);
  const p = ensureParticipant(db, { eventId, email: 'owner@example.test' }); const before = claimResource(db, eventId, p.teamId);
  assert.throws(() => importResourcesCsv(db, eventId, csvFor(['NEW','A1'],'https://workshop-b.test/?code=B')), /其他 Workshop/);
  assert.deepEqual(importResourcesCsv(db, eventId, csvFor(['A1','A2'])), { added: 0, skipped: 2 });
  assert.equal(eventView(db, eventId).workshops.length, 2);
  assert.throws(() => importResourcesCsv(db, eventId, 'team_code\nNEW'), /两列模板/);
  assert.equal(resourceInventory(db, eventId).total, 2); assert.deepEqual(claimResource(db, eventId, p.teamId), before);
});
test('Configuration retries do not duplicate entries; stale, foreign and invalid changes are atomic', t => {
  const { db, event, input } = fixture(t);
  assert.deepEqual(updateEventResources(db, eventId, input), event);
  assert.throws(() => updateEventResources(db, eventId, { ...event, workshops: event.workshops.slice(0, 1) }), /不能移除/);
  assert.throws(() => updateEventResources(db, eventId, { ...event, workshops: [event.workshops[0], { ...event.workshops[1], workshopUrl: 'javascript:bad' }] }), /Workshop URL/);
  db.prepare('INSERT INTO events (id,name,created_at) VALUES (?,?,?)').run('other', 'Other', 'then');
  db.prepare('INSERT INTO workshops (id,event_id,position,url) VALUES (?,?,?,?)').run('foreign', 'other', 1, 'https://foreign.test/');
  assert.throws(() => updateEventResources(db, eventId, { ...event, workshops: [...event.workshops, { ...event.workshops[0], id: 'foreign' }] }), /不属于/);
  importResourcesCsv(db, eventId, csvFor(['A']));
  assert.throws(() => db.prepare('UPDATE resources SET workshop_id=?').run('foreign'), /FOREIGN KEY/);
  assert.deepEqual(eventView(db, eventId), event);
});
test('An unconfigured bound Workshop is skipped without rebinding its codes to an available Workshop', t => {
  const { db, event, a, b } = fixture(t);
  importResourcesCsv(db, eventId, csvFor(['A'])); importResourcesCsv(db, eventId, csvFor(['B'],'https://workshop-b.test/?code=B'));
  db.prepare('UPDATE workshops SET url=? WHERE id=?').run('', a);
  const p = ensureParticipant(db, { eventId, email: 'p@example.test' }); assert.equal(claimResource(db, eventId, p.teamId).gamePortalCode, 'B');
  const q = ensureParticipant(db, { eventId, email: 'q@example.test' }); assert.equal(claimResource(db, eventId, q.teamId), null);
  updateEventResources(db, eventId, event); assert.equal(claimResource(db, eventId, q.teamId).gamePortalCode, 'A');
});

test('A mixed CSV automatically creates any number of reusable entries without prior setup', t => {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  const csv = 'workshop_url,team_code\nhttps://one.test/,A1\nhttps://two.test/,B1\nhttps://one.test/,A2\nhttps://three.test/,C1';
  assert.deepEqual(importResourcesCsv(db, eventId, csv), {added:4,skipped:0});
  const event = eventView(db,eventId); assert.equal(event.workshops.length,3);
  assert.deepEqual(importResourcesCsv(db,eventId,csv), {added:0,skipped:4});
  assert.equal(eventView(db,eventId).workshops.length,3);
  assert.equal(event.resourcesReady,false);
  updateEventResources(db,eventId,{...event,gamePortalUrl:'https://portal.test/'});
  const urls = [1,2,3,4].map(i => claimResource(db,eventId,ensureParticipant(db,{eventId,email:`auto-${i}@example.test`}).teamId).workshopUrl);
  assert.deepEqual(urls,['https://one.test/','https://two.test/','https://one.test/','https://three.test/']);
});

test('Optional tutorial is validated, saved atomically, cleared and retained across startup seeding', t => {
  const { db, event } = fixture(t);
  const tutorialUrl = 'https://example.feishu.cn/docx/tutorial?from=workshop';
  const saved = updateEventResources(db,eventId,{...event,tutorialUrl});
  assert.equal(saved.tutorialUrl,tutorialUrl);
  seedEvent(db,{tutorialUrl:''}); assert.equal(eventView(db,eventId).tutorialUrl,tutorialUrl);
  for (const bad of ['javascript:alert(1)','https://user:password@example.test/',42]) {
    assert.throws(() => updateEventResources(db,eventId,{...saved,tutorialUrl:bad}), /补充教程 URL/);
    assert.deepEqual(eventView(db,eventId),saved);
  }
  const {tutorialUrl: _, ...legacyInput} = saved;
  assert.equal(updateEventResources(db,eventId,legacyInput).tutorialUrl,tutorialUrl);
  assert.equal(updateEventResources(db,eventId,{...saved,tutorialUrl:'  '}).tutorialUrl,'');
});
