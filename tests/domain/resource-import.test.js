import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../src/db/sqlite.js';
import { parseResourceCsv, importResourcesCsv, claimResource, resourceInventory } from '../../src/domain/resource.js';
import { eventView, updateEventResources } from '../../src/domain/event.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { eventId, header, row, configureEvent, csvFor, defaultWorkshopUrl } from '../helpers.js';
function fixture(t) { const db = openDatabase(':memory:'); t.after(() => db.close()); configureEvent(db); return db; }

test('Two-column CSV supports BOM, quoted URL/code fields and more than 32 entries', t => {
  const db = fixture(t);
  assert.equal(parseResourceCsv('\uFEFFworkshop_url,team_code\r\n"https://workshop.test/?x=a,b","A,""B"""')[0].gamePortalCode, 'A,"B"');
  const csv = [header, ...Array.from({ length: 40 }, (_, i) => row(String(i)))].join('\n');
  assert.deepEqual(importResourcesCsv(db, eventId, csv), { added: 40, skipped: 0 });
  assert.deepEqual(resourceInventory(db, eventId), { total: 40, assigned: 0, remaining: 40 });
});
test('Malformed rows reject the whole batch with physical line numbers; old header is refused', t => {
  const db = fixture(t);
  assert.throws(() => importResourcesCsv(db, eventId, 'workshop_url,team_code\nhttps://w.test/,VALID\n\nA,B,extra'), /第 4 行/);
  assert.equal(resourceInventory(db, eventId).total, 0);
  for (const [csv, message] of [['workshop_url,team_code\n"broken', /引号未闭合/], ['workshop_url,team_code\n"a"b', /引号格式/], ['workshop_url,team_code\nhttps://w.test/,""', /第 2 行/], ['id,label,workshop_url,workshop_code,game_portal_url,game_portal_code\nx,x,x,x,x,x', /两列模板/]]) assert.throws(() => parseResourceCsv(csv), message);
});
test('Duplicate codes within and across batches are skipped, assigned codes stay fixed', t => {
  const db = fixture(t);
  assert.deepEqual(importResourcesCsv(db, eventId, csvFor(['A','A','B'])), { added: 2, skipped: 1 });
  const p = ensureParticipant(db, { eventId, email: 'a@example.test' }), first = claimResource(db, eventId, p.teamId);
  assert.deepEqual(importResourcesCsv(db, eventId, csvFor(['A','B','C'])), { added: 1, skipped: 2 });
  assert.equal(claimResource(db, eventId, p.teamId).id, first.id);
  assert.deepEqual(resourceInventory(db, eventId), { total: 3, assigned: 1, remaining: 2 });
});
test('Shared configuration changes all views without replacing individual allocation; invalid save is atomic', t => {
  const db = fixture(t); importResourcesCsv(db, eventId, csvFor(['A']));
  const p = ensureParticipant(db, { eventId, email: 'a@example.test' }), first = claimResource(db, eventId, p.teamId);
  const initial = eventView(db, eventId);
  assert.throws(() => updateEventResources(db, eventId, { ...initial, workshops: [{ ...initial.workshops[0], workshopUrl: 'javascript:alert(1)' }] }), /Workshop URL/);
  assert.throws(() => updateEventResources(db, eventId, { ...initial, gamePortalUrl: 'https://user:password@portal.test/' }), /Player Portal URL/);
  assert.throws(() => updateEventResources(db, eventId, { ...initial, workshops: [{ ...initial.workshops[0], workshopCode: 'a\nb' }] }), /单行/);
  assert.deepEqual(eventView(db, eventId), initial);
  updateEventResources(db, eventId, { ...initial, workshops: [{ ...initial.workshops[0], workshopUrl: 'https://workshop.test/?event=shared', workshopCode: '' }] });
  const changed = claimResource(db, eventId, p.teamId);
  assert.equal(changed.id, first.id); assert.equal(changed.gamePortalCode, first.gamePortalCode);
  assert.equal(changed.workshopCode, ''); assert.equal(changed.workshopUrl, 'https://workshop.test/?event=shared');
});
test('Unconfigured public URLs do not consume inventory; setting them enables the original Team to claim', t => {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  importResourcesCsv(db, eventId, csvFor(['A'])); const p = ensureParticipant(db, { eventId, email: 'a@example.test' });
  assert.equal(claimResource(db, eventId, p.teamId), null); assert.equal(resourceInventory(db, eventId).remaining, 1);
  configureEvent(db); assert.equal(claimResource(db, eventId, p.teamId).gamePortalCode, 'A');
});
test('Failed allocation rolls back and can be retried without consuming another code', t => {
  const db = fixture(t); importResourcesCsv(db, eventId, header + '\n' + row());
  const p = ensureParticipant(db, { eventId, email: 'a@example.test' });
  db.exec("CREATE TRIGGER fail_claim BEFORE UPDATE ON resources BEGIN SELECT RAISE(ABORT, 'injected'); END;");
  assert.throws(() => claimResource(db, eventId, p.teamId), /injected/);
  assert.equal(resourceInventory(db, eventId).assigned, 0); db.exec('DROP TRIGGER fail_claim');
  const first = claimResource(db, eventId, p.teamId); assert.deepEqual(claimResource(db, eventId, p.teamId), first);
});

test('CSV validates URLs, accepts reversed headers, and rejects the obsolete one-column format', t => {
  const db = fixture(t);
  for (const url of ['', 'javascript:alert(1)', 'https://name:password@workshop.test/']) {
    assert.throws(() => importResourcesCsv(db, eventId, csvFor(['VALID']) + '\n' + url + ',BAD'), /第 3 行.*Workshop URL/);
    assert.equal(resourceInventory(db, eventId).total, 0);
  }
  assert.throws(() => parseResourceCsv('team_code\nA'), /两列模板/);
  assert.equal(parseResourceCsv('team_code,workshop_url\nA,HTTPS://WORKSHOP.TEST')[0].workshopUrl, 'https://workshop.test/');
  assert.equal(parseResourceCsv('team_code,workshop_url\nA,' + defaultWorkshopUrl)[0].gamePortalCode, 'A');
});
