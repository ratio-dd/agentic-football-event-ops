import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../src/db/sqlite.js';
import { defaultEventConfig, updateEventConfig } from '../../src/config/event-config.js';
import { competitionPlan, validateCompetitionRules, knockoutFirstRound } from '../../src/domain/competition-plan.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { claimResource } from '../../src/domain/resource.js';
import { competitionView, freezeRoster, setQualification } from '../../src/domain/competition.js';
import { eventId, seedResources } from '../helpers.js';

function insertQualifiedTeams(db, count) {
  seedResources(db, count);
  return Array.from({ length: count }, (_, index) => {
    const participant = ensureParticipant(db, { eventId, email: `plan${index}@example.test` });
    claimResource(db, eventId, participant.teamId);
    setQualification(db, eventId, participant.teamId, true);
    return participant.teamId;
  });
}

test('competition plan rejects configurations that would create empty or one-team groups', () => {
  const base = defaultEventConfig().competition;
  const rules = { ...base, minTeams: 2, maxTeams: 32, maxTeamsPerGroup: 2, qualifiersPerGroup: 2 };
  assert.deepEqual(competitionPlan(rules, 4), { groupCount: 2, qualifiersPerGroup: 2, totalQualifiers: 4, minGroupSize: 2, maxGroupSize: 2 });
  assert.deepEqual(competitionPlan(rules, 8), { groupCount: 4, qualifiersPerGroup: 2, totalQualifiers: 8, minGroupSize: 2, maxGroupSize: 2 });
  for (const count of [5, 6, 7, 9, 10]) assert.throws(() => competitionPlan(rules, count), /每组至少需要 2 队/);
  assert.throws(() => competitionPlan({ ...base, minTeams: 2, maxTeams: 32, maxTeamsPerGroup: 3, qualifiersPerGroup: 2 }, 7), /每组至少需要 2 队/);
  assert.throws(() => competitionPlan(rules, 1), /参赛队伍须为/);
});

test('enumerated team counts and rule combinations always yield a valid or explicitly rejected plan', () => {
  const base = defaultEventConfig().competition;
  for (const maxTeamsPerGroup of [2, 3, 4, 8]) {
    for (const qualifiersPerGroup of [1, 2, 4, 8]) {
      if (qualifiersPerGroup > maxTeamsPerGroup) continue;
      const rules = { ...base, minTeams: 2, maxTeams: 32, maxTeamsPerGroup, qualifiersPerGroup };
      for (let teamCount = 2; teamCount <= 16; teamCount += 1) {
        let plan;
        try { plan = competitionPlan(rules, teamCount); } catch { continue; }
        assert.equal(plan.qualifiersPerGroup, qualifiersPerGroup);
        assert.ok(plan.minGroupSize >= Math.max(2, qualifiersPerGroup));
        assert.ok(plan.maxGroupSize <= maxTeamsPerGroup);
        assert.ok(plan.totalQualifiers >= 2 && (plan.totalQualifiers & (plan.totalQualifiers - 1)) === 0);
      }
    }
  }
});

test('knockout seeding is explicit, deterministic and pairs top seeds against bottom seeds', () => {
  assert.deepEqual(knockoutFirstRound(['A1', 'A2', 'B1', 'B2']), [['A1', 'B2'], ['A2', 'B1']]);
  assert.deepEqual(knockoutFirstRound(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2']), [
    ['A1', 'D2'], ['A2', 'D1'], ['B1', 'C2'], ['B2', 'C1'],
  ]);
  assert.throws(() => knockoutFirstRound(['A1', 'B1', 'C1']), /2 的幂/);
});

test('config save rejects non-power-of-two qualifiers and rules with no usable team count', t => {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  assert.throws(() => updateEventConfig(db, eventId, { competition: { qualifiersPerGroup: 3 } }), /2 的幂/);
  assert.throws(() => updateEventConfig(db, eventId, { competition: { minTeams: 2, maxTeams: 2, maxTeamsPerGroup: 2, qualifiersPerGroup: 1 } }), /无法生成有效赛程/);
  assert.throws(() => validateCompetitionRules({ ...defaultEventConfig().competition, qualifiersPerGroup: 6 }), /2 的幂/);
  assert.deepEqual(validateCompetitionRules(defaultEventConfig().competition), undefined);
});

test('freezing an invalid team count fails before locking the roster', t => {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  updateEventConfig(db, eventId, { competition: { minTeams: 4, maxTeams: 8, maxTeamsPerGroup: 2, qualifiersPerGroup: 2 } });
  const teamIds = insertQualifiedTeams(db, 5);
  assert.throws(() => freezeRoster(db, eventId, { teamIds }), /每组至少需要 2 队/);
  assert.equal(competitionView(db, eventId).frozenAt, null);
  assert.equal(competitionView(db, eventId).frozenTeamIds.length, 0);
});
