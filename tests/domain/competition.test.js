import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../src/db/sqlite.js';
import { ensureParticipant } from '../../src/domain/participant.js';
import { claimResource } from '../../src/domain/resource.js';
import { moveTeamMembers, splitTeamMembers } from '../../src/domain/team.js';
import {
  advanceGroupRound, advanceKnockoutRound, competitionView, freezeRoster, generateGroups,
  generateKnockout, participantCompetitionView, publicTournament, recordResult, setQualification,
  unfreezeRoster, voidTournament,
} from '../../src/domain/competition.js';
import { eventId, seedResources } from '../helpers.js';

function fixture(t, count = 8) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  seedResources(db, count);
  return db;
}
function join(db, email) {
  const participant = ensureParticipant(db, { eventId, email });
  const resource = claimResource(db, eventId, participant.teamId);
  return { participant, teamId: participant.teamId, resource };
}
function eightTeams(db) {
  return Array.from({ length: 8 }, (_, index) => join(db, `team${index + 1}@example.test`));
}
function qualifyAll(db, teams) {
  teams.forEach(team => setQualification(db, eventId, team.teamId, true));
}
function currentGroupMatches(db) {
  const tournament = publicTournament(db, eventId);
  return tournament.matches.filter(match => match.stage === 'group' && match.round === tournament.currentGroupRound);
}
function finishGroupRound(db, scoreFor = () => [1, 0]) {
  const before = publicTournament(db, eventId);
  const matches = currentGroupMatches(db);
  matches.forEach((match, index) => recordResult(db, eventId, match.id, { scoreA: scoreFor(index, match)[0], scoreB: scoreFor(index, match)[1] }));
  if (before.currentGroupRound < before.totalGroupRounds) advanceGroupRound(db, eventId);
}

test('qualification requires a resource, freezing locks teams, and unfreezing unlocks them', t => {
  const db = fixture(t), teams = Array.from({ length: 9 }, (_, index) => join(db, `p${index}@example.test`));
  assert.equal(teams[8].resource, null);
  assert.throws(() => setQualification(db, eventId, teams[8].teamId, true), /领取资源/);
  assert.throws(() => setQualification(db, eventId, teams[0].teamId, 'yes'), /明确/);
  teams.slice(0, 4).forEach(team => setQualification(db, eventId, team.teamId, true));
  assert.equal(competitionView(db, eventId).qualifiedTeamIds.length, 4);
  assert.throws(() => freezeRoster(db, eventId, { teamIds: teams.slice(0, 3).map(team => team.teamId) }), /4–32/);
  freezeRoster(db, eventId, { teamIds: teams.slice(0, 4).map(team => team.teamId) });
  assert.equal(competitionView(db, eventId).frozenTeamIds.length, 4);
  assert.throws(() => moveTeamMembers(db, eventId, teams[0].teamId, { memberIds: [teams[0].participant.id], targetTeamId: teams[1].teamId }), /冻结参赛名单/);
  assert.throws(() => splitTeamMembers(db, eventId, teams[0].teamId, { memberIds: [teams[0].participant.id] }), /冻结参赛名单/);
  assert.throws(() => setQualification(db, eventId, teams[4].teamId, true), /冻结/);
  assert.throws(() => freezeRoster(db, eventId), /已冻结/);
  unfreezeRoster(db, eventId);
  assert.equal(competitionView(db, eventId).frozenTeamIds.length, 0);
  teams[0].resource = teams[0].resource;
  setQualification(db, eventId, teams[0].teamId, false);
  assert.equal(competitionView(db, eventId).qualifiedTeamIds.length, 3);
});

test('eight qualified teams form two round-robin groups and standings accumulate points', t => {
  const db = fixture(t), teams = eightTeams(db);
  qualifyAll(db, teams); freezeRoster(db, eventId); generateGroups(db, eventId);
  let view = competitionView(db, eventId);
  assert.equal(view.tournament.groupCount, 2);
  assert.equal(view.tournament.qualifiersPerGroup, 2);
  assert.equal(view.tournament.totalGroupRounds, 3);
  assert.equal(view.tournament.currentGroupRound, 1);
  assert.deepEqual(view.tournament.groups.map(group => group.id), ['A', 'B']);
  assert.ok(view.tournament.groups.every(group => group.teamIds.length === 4));
  const roundOne = currentGroupMatches(db);
  assert.equal(roundOne.length, 4);
  for (const group of view.tournament.groups) {
    const groupMatches = view.tournament.matches.filter(match => match.groupId === group.id);
    assert.equal(groupMatches.length, 6);
    const pairs = new Set(groupMatches.map(match => [match.teamAId, match.teamBId].sort().join('|')));
    assert.equal(pairs.size, 6);
  }
  const roundTwoMatch = view.tournament.matches.find(match => match.round === 2);
  assert.throws(() => recordResult(db, eventId, roundTwoMatch.id, { scoreA: 1, scoreB: 0 }), /尚未开放/);
  assert.throws(() => advanceGroupRound(db, eventId), /未完成/);
  recordResult(db, eventId, roundOne[0].id, { scoreA: 2, scoreB: 1 });
  finishGroupRound(db, () => [1, 0]);
  view = competitionView(db, eventId);
  assert.equal(view.tournament.currentGroupRound, 2);
  assert.ok(view.tournament.groups[0].standings.some(row => row.played === 1 && row.points === 3));
  assert.throws(() => recordResult(db, eventId, roundOne[0].id, { scoreA: 1.5, scoreB: 0 }), /整数/);
  assert.throws(() => recordResult(db, eventId, roundOne[0].id, { scoreA: -1, scoreB: 0 }), /整数/);
});

test('knockout seeds top two per group, creates final and third-place, and locks previous rounds', t => {
  const db = fixture(t), teams = eightTeams(db);
  qualifyAll(db, teams); freezeRoster(db, eventId); generateGroups(db, eventId);
  for (let round = 1; round <= 3; round += 1) finishGroupRound(db, () => [1, 0]);
  const groupView = competitionView(db, eventId).tournament;
  assert.equal(groupView.currentGroupRound, 3);
  const qualified = groupView.groups.flatMap(group => group.standings.slice(0, 2).map(row => row.teamId));
  const tournament = generateKnockout(db, eventId);
  assert.equal(tournament.status, 'knockout');
  assert.equal(tournament.totalKnockoutRounds, 2);
  const semis = tournament.knockoutMatches.filter(match => match.round === 1);
  assert.equal(semis.length, 2);
  const expectedSeeds = groupView.groups.flatMap(group => group.standings.slice(0, 2).map(row => row.teamId));
  assert.deepEqual([semis[0].teamAId, semis[0].teamBId], [expectedSeeds[0], expectedSeeds[3]]);
  assert.deepEqual([semis[1].teamAId, semis[1].teamBId], [expectedSeeds[1], expectedSeeds[2]]);
  assert.equal(qualified.length, 4);
  assert.throws(() => advanceKnockoutRound(db, eventId), /未完成/);
  recordResult(db, eventId, semis[0].id, { scoreA: 2, scoreB: 1 });
  assert.throws(() => recordResult(db, eventId, semis[1].id, { scoreA: 1, scoreB: 1 }), /分出胜负/);
  recordResult(db, eventId, semis[1].id, { scoreA: 0, scoreB: 1 });
  const completedGroup = competitionView(db, eventId).tournament;
  assert.throws(() => recordResult(db, eventId, completedGroup.matches[0].id, { scoreA: 1, scoreB: 1 }), /小组赛赛果已锁定/);
  const next = advanceKnockoutRound(db, eventId);
  assert.equal(next.currentKnockoutRound, 2);
  const finals = next.knockoutMatches.filter(match => match.round === 2);
  assert.equal(finals.length, 2);
  const final = finals.find(match => match.placement === 'final'), third = finals.find(match => match.placement === 'third_place');
  assert.deepEqual([final.teamAId, final.teamBId], [semis[0].teamAId, semis[1].teamBId]);
  assert.deepEqual([third.teamAId, third.teamBId], [semis[0].teamBId, semis[1].teamAId]);
  recordResult(db, eventId, final.id, { scoreA: 3, scoreB: 1 });
  recordResult(db, eventId, third.id, { scoreA: 1, scoreB: 0 });
  assert.throws(() => advanceKnockoutRound(db, eventId), /已全部完成/);
  assert.equal(publicTournament(db, eventId).knockoutMatches.find(match => match.placement === 'final').winnerId, semis[0].teamAId);
  const participantView = participantCompetitionView(db, eventId, final.teamAId);
  const matchIds = participantView.tournament.matches.map(match => match.id);
  assert.equal(new Set(matchIds).size, matchIds.length);
  assert.equal(matchIds.filter(id => id === final.id).length, 1);
});

test('voiding a tournament removes matches and unfreezes roster while keeping qualifications', t => {
  const db = fixture(t, 4), teams = Array.from({ length: 4 }, (_, index) => join(db, `v${index}@example.test`));
  qualifyAll(db, teams); freezeRoster(db, eventId); generateGroups(db, eventId);
  assert.ok(competitionView(db, eventId).tournament);
  voidTournament(db, eventId, '测试作废');
  const view = competitionView(db, eventId);
  assert.equal(view.tournament, null); assert.equal(view.frozenAt, null); assert.equal(view.frozenTeamIds.length, 0);
  assert.equal(view.qualifiedTeamIds.length, 4);
  assert.equal(db.prepare('SELECT count(*) n FROM matches WHERE event_id = ?').get(eventId).n, 0);
  const participantView = participantCompetitionView(db, eventId, teams[0].teamId);
  assert.equal(participantView.qualified, true); assert.equal(participantView.tournament, null);
});
