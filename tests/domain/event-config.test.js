import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { openDatabase } from '../../src/db/sqlite.js';
import { eventView } from '../../src/domain/event.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { claimResource } from '../../src/domain/resource.js';
import { advanceGroupRound, competitionView, freezeRoster, generateGroups, generateKnockout, recordResult, setQualification } from '../../src/domain/competition.js';
import { getEventConfig, resetEventConfig, themeCss, updateEventConfig } from '../../src/config/event-config.js';
import { eventId, seedResources } from '../helpers.js';

function fixture(t) { const db = openDatabase(':memory:'); t.after(() => db.close()); return db; }
function join(db, email) { const participant = ensureParticipant(db, { eventId, email }); claimResource(db, eventId, participant.teamId); return participant; }

test('event config defaults preserve the current AFC behavior and generate theme variables', t => {
  const db = fixture(t), config = getEventConfig(db, eventId);
  assert.equal(config.brand.name, 'Agentic Football');
  assert.equal(config.labels.workshop, 'Workshop');
  assert.equal(config.labels.portal, 'Player Portal');
  assert.equal(config.labels.teamCode, 'Team Code');
  assert.equal(config.labels.eventCode, 'Event Code');
  assert.equal(config.features.teamGrouping, true);
  assert.equal(config.features.competition, true);
  assert.equal(config.features.display, true);
  assert.equal(config.competition.minTeams, 4);
  assert.equal(config.competition.points.win, 3);
  const css = themeCss(config);
  assert.match(css, /--event-primary:#0f3d2e/);
  assert.match(css, /--event-accent:#c6f36b/);
});

test('partial config updates merge, persist, sync event name and reject invalid values', t => {
  const db = fixture(t);
  const updated = updateEventConfig(db, eventId, {
    brand: { name: 'Community Lab' }, labels: { workshop: 'Lab' }, theme: { primary: '#123456' },
    copy: { participantIntro: '先完成 {workshop}。' }, features: { display: false }, competition: { points: { win: 2 } },
  });
  assert.equal(updated.brand.name, 'Community Lab');
  assert.equal(updated.brand.label, 'Workshop');
  assert.equal(updated.labels.workshop, 'Lab');
  assert.equal(updated.theme.primary, '#123456');
  assert.equal(updated.features.display, false);
  assert.equal(updated.competition.points.win, 2);
  assert.equal(updated.competition.points.draw, 1);
  assert.equal(db.prepare('SELECT name FROM events WHERE id = ?').get(eventId).name, 'Community Lab');
  assert.equal(getEventConfig(db, eventId).brand.name, 'Community Lab');
  assert.throws(() => updateEventConfig(db, eventId, { theme: { primary: 'red' } }), /十六进制颜色/);
  assert.throws(() => updateEventConfig(db, eventId, { unknown: true }), /未知配置段/);
  assert.throws(() => updateEventConfig(db, eventId, { competition: { minTeams: 10, maxTeams: 4 } }), /不能小于/);
  assert.throws(() => updateEventConfig(db, eventId, { labels: { teamCode: '' } }), /不能为空/);
  assert.equal(getEventConfig(db, eventId).theme.primary, '#123456');
});

test('staff event name and config survive a restart even when EVENT_NAME is set', t => {
  const directory = mkdtempSync(joinPath(tmpdir(), 'afc-name-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = joinPath(directory, 'minimal.db');
  let db = openDatabase(file, { name: 'Env Name' });
  t.after(() => { try { db.close(); } catch { /* already closed */ } });
  assert.equal(eventView(db, eventId).name, 'Env Name');
  updateEventConfig(db, eventId, { brand: { name: 'Community Lab' } });
  db.close();
  db = openDatabase(file, { name: 'Env Override' });
  assert.equal(eventView(db, eventId).name, 'Community Lab');
  assert.equal(getEventConfig(db, eventId).brand.name, 'Community Lab');
  assert.equal(db.prepare('SELECT name FROM events WHERE id = ?').get(eventId).name, 'Community Lab');
});

test('config reads reuse a frozen validated snapshot and refresh when stored config changes', t => {
  const db = fixture(t);
  const first = getEventConfig(db, eventId);
  assert.equal(first, getEventConfig(db, eventId));
  assert.equal(Object.isFrozen(first), true);
  assert.equal(Object.isFrozen(first.labels), true);
  assert.equal(Object.isFrozen(first.competition.points), true);
  updateEventConfig(db, eventId, { brand: { name: 'Next Lab' } });
  const next = getEventConfig(db, eventId);
  assert.notEqual(next, first);
  assert.equal(next.brand.name, 'Next Lab');
  assert.equal(Object.isFrozen(next), true);
  assert.equal(getEventConfig(db, eventId), next);
});

test('corrupt stored config fails explicitly and reset restores a valid config', t => {
  const db = fixture(t);
  updateEventConfig(db, eventId, { brand: { name: 'Broken Lab' } });
  db.prepare('UPDATE events SET config_json = ? WHERE id = ?').run('{bad json', eventId);
  assert.throws(() => getEventConfig(db, eventId), error => error.code === 'EVENT_CONFIG_CORRUPT');
  assert.throws(() => eventView(db, eventId), error => error.code === 'EVENT_CONFIG_CORRUPT');
  const reset = resetEventConfig(db, eventId);
  assert.equal(reset.brand.name, 'Broken Lab');
  assert.equal(reset.labels.workshop, 'Workshop');
  assert.equal(getEventConfig(db, eventId).brand.name, 'Broken Lab');
  assert.equal(eventView(db, eventId).name, 'Broken Lab');
});

test('corrupt tournament rules snapshot fails explicitly instead of using current config', t => {
  const db = fixture(t); seedResources(db, 4);
  const teams = Array.from({ length: 4 }, (_, index) => join(db, `snapshot${index}@example.test`));
  teams.forEach(team => setQualification(db, eventId, team.teamId, true));
  freezeRoster(db, eventId); generateGroups(db, eventId);
  db.prepare('UPDATE tournaments SET rules_json = ? WHERE event_id = ?').run('{bad json', eventId);
  assert.throws(() => competitionView(db, eventId), error => error.code === 'TOURNAMENT_RULES_CORRUPT');
});

test('competition rules are read from config and snapshotted into the generated tournament', t => {
  const db = fixture(t); seedResources(db, 4);
  updateEventConfig(db, eventId, { competition: { maxTeamsPerGroup: 2, qualifiersPerGroup: 1, points: { win: 2, draw: 1, loss: 0 }, thirdPlace: false } });
  const teams = Array.from({ length: 4 }, (_, index) => join(db, `rules${index}@example.test`));
  teams.forEach(team => setQualification(db, eventId, team.teamId, true));
  freezeRoster(db, eventId); generateGroups(db, eventId);
  let tournament = competitionView(db, eventId).tournament;
  assert.equal(tournament.groupCount, 2);
  assert.equal(tournament.qualifiersPerGroup, 1);
  assert.equal(tournament.totalGroupRounds, 1);
  assert.equal(tournament.rules.points.win, 2);
  const matches = tournament.matches.filter(match => match.stage === 'group');
  assert.equal(matches.length, 2);
  matches.forEach(match => recordResult(db, eventId, match.id, { scoreA: 1, scoreB: 0 }));
  tournament = competitionView(db, eventId).tournament;
  assert.ok(tournament.groups.every(group => group.standings.some(row => row.points === 2)));
  assert.throws(() => updateEventConfig(db, eventId, { competition: { points: { win: 3 } } }), /已有赛程/);
  assert.equal(competitionView(db, eventId).tournament.rules.points.win, 2);
  const knockout = generateKnockout(db, eventId);
  assert.equal(knockout.totalKnockoutRounds, 1);
  assert.equal(knockout.knockoutMatches.length, 1);
  assert.equal(knockout.knockoutMatches[0].placement, 'final');
  const final = knockout.knockoutMatches[0];
  recordResult(db, eventId, final.id, { scoreA: 1, scoreB: 0 });
  assert.throws(() => advanceGroupRound(db, eventId), /没有进行中的小组赛/);
});
