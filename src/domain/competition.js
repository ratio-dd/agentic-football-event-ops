import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from './errors.js';
import { getEventConfig } from '../config/event-config.js';
import { competitionPlan } from './competition-plan.js';

function now() { return new Date().toISOString(); }
function audit(db, eventId, action, detail, teamId = null) {
  db.prepare('INSERT INTO audit_log (id, event_id, action, team_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), eventId, action, teamId, detail, now());
}
export function teamCodeMap(db, eventId) {
  return new Map(db.prepare('SELECT id, code, qualified_at AS qualifiedAt FROM teams WHERE event_id = ?').all(eventId)
    .map(team => [team.id, team]));
}
function groupLabel(index) { let value = index + 1, label = ''; while (value > 0) { value -= 1; label = String.fromCharCode(65 + (value % 26)) + label; value = Math.floor(value / 26); } return label; }

function tournamentRow(db, eventId) {
  const row = db.prepare('SELECT event_id AS eventId, status, group_count AS groupCount, qualifiers_per_group AS qualifiersPerGroup, current_group_round AS currentGroupRound, total_group_rounds AS totalGroupRounds, current_knockout_round AS currentKnockoutRound, total_knockout_rounds AS totalKnockoutRounds, rules_json AS rulesJson, created_at AS createdAt FROM tournaments WHERE event_id = ?').get(eventId);
  if (!row) return null;
  let rules = {};
  try { rules = JSON.parse(row.rulesJson || '{}'); } catch { rules = {}; }
  const fallback = getEventConfig(db, eventId).competition;
  const { rulesJson: _rulesJson, ...rest } = row;
  return { ...rest, rules: { ...fallback, ...rules, points: { ...fallback.points, ...(rules.points || {}) } } };
}
function groupRows(db, eventId) {
  return db.prepare('SELECT g.group_id AS id, g.position, t.team_id AS teamId, t.slot FROM tournament_groups g LEFT JOIN tournament_group_teams t ON t.event_id = g.event_id AND t.group_id = g.group_id WHERE g.event_id = ? ORDER BY g.position, t.slot').all(eventId);
}
function matchRows(db, eventId) {
  return db.prepare('SELECT id, stage, group_id AS groupId, round, placement, team_a_id AS teamAId, team_b_id AS teamBId, source_a_id AS sourceAId, source_b_id AS sourceBId, score_a AS scoreA, score_b AS scoreB, status, winner_id AS winnerId FROM matches WHERE event_id = ? ORDER BY CASE stage WHEN \'group\' THEN 0 ELSE 1 END, round, group_id, CASE placement WHEN \'third_place\' THEN 1 ELSE 0 END, rowid').all(eventId);
}

function standingsFor(db, eventId, tournament, groupId, codes) {
  const teams = groupRows(db, eventId).filter(row => row.id === groupId);
  const points = tournament.rules?.points || getEventConfig(db, eventId).competition.points;
  const rows = new Map(teams.map(row => [row.teamId, { teamId: row.teamId, label: codes.get(row.teamId)?.code || '待定', played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 }]));
  matchRows(db, eventId).filter(match => match.stage === 'group' && match.groupId === groupId && match.status === 'completed').forEach(match => {
    const a = rows.get(match.teamAId), b = rows.get(match.teamBId);
    if (!a || !b) return;
    a.played += 1; b.played += 1;
    a.goalsFor += match.scoreA; a.goalsAgainst += match.scoreB;
    b.goalsFor += match.scoreB; b.goalsAgainst += match.scoreA;
    if (match.scoreA > match.scoreB) { a.won += 1; a.points += points.win; b.lost += 1; b.points += points.loss; }
    else if (match.scoreA < match.scoreB) { b.won += 1; b.points += points.win; a.lost += 1; a.points += points.loss; }
    else { a.drawn += 1; b.drawn += 1; a.points += points.draw; b.points += points.draw; }
  });
  const list = [...rows.values()];
  list.forEach(row => { row.goalDifference = row.goalsFor - row.goalsAgainst; });
  return list.sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.label.localeCompare(b.label));
}

export function publicTournament(db, eventId) {
  const tournament = tournamentRow(db, eventId);
  if (!tournament) return null;
  const codes = teamCodeMap(db, eventId);
  const matches = matchRows(db, eventId).map(match => ({
    ...match,
    teamALabel: codes.get(match.teamAId)?.code || '待定',
    teamBLabel: codes.get(match.teamBId)?.code || '待定',
    winnerLabel: match.winnerId ? codes.get(match.winnerId)?.code || '待定' : null,
  }));
  const groups = [...new Set(groupRows(db, eventId).map(row => row.id))].map(id => ({
    id,
    teamIds: groupRows(db, eventId).filter(row => row.id === id).map(row => row.teamId),
    standings: standingsFor(db, eventId, tournament, id, codes),
  }));
  return {
    ...tournament,
    groups,
    matches,
    knockoutMatches: matches.filter(match => match.stage === 'knockout'),
  };
}

export function competitionView(db, eventId) {
  const competition = db.prepare('SELECT frozen_at AS frozenAt FROM competitions WHERE event_id = ?').get(eventId) || null;
  const frozenTeamIds = competition ? db.prepare('SELECT team_id AS teamId FROM competition_teams WHERE event_id = ? ORDER BY position').all(eventId).map(row => row.teamId) : [];
  const qualifiedTeamIds = db.prepare('SELECT id FROM teams WHERE event_id = ? AND qualified_at IS NOT NULL ORDER BY code').all(eventId).map(row => row.id);
  return { frozenAt: competition?.frozenAt || null, frozenTeamIds, qualifiedTeamIds, tournament: publicTournament(db, eventId) };
}

export function participantCompetitionView(db, eventId, teamId) {
  if (!getEventConfig(db, eventId).features.competition) return { qualified: false, tournament: null };
  const team = db.prepare('SELECT id, code, qualified_at AS qualifiedAt FROM teams WHERE event_id = ? AND id = ?').get(eventId, teamId);
  if (!team?.qualifiedAt) return { qualified: false, tournament: null };
  const tournament = publicTournament(db, eventId);
  if (!tournament) return { qualified: true, tournament: null };
  const group = tournament.groups.find(candidate => candidate.teamIds.includes(teamId)) || null;
  const matches = tournament.matches.filter(match => match.teamAId === teamId || match.teamBId === teamId);
  return { qualified: true, tournament: { status: tournament.status, currentGroupRound: tournament.currentGroupRound, currentKnockoutRound: tournament.currentKnockoutRound, group, matches } };
}

export function setQualification(db, eventId, teamId, qualified) {
  if (!getEventConfig(db, eventId).features.competition) throw new ConflictError('赛程与积分未启用', 409);
  if (typeof qualified !== 'boolean') throw new ValidationError('请明确设置参赛确认或取消');
  const team = db.prepare('SELECT id, code FROM teams WHERE event_id = ? AND id = ?').get(eventId, teamId);
  if (!team) throw new NotFoundError('未找到队伍');
  if (tournamentRow(db, eventId)) throw new ConflictError('赛程已生成，请先作废赛程后再调整参赛确认', 409);
  if (db.prepare('SELECT 1 FROM competitions WHERE event_id = ?').get(eventId)) throw new ConflictError('参赛名单已冻结，请先解除冻结', 409);
  if (qualified && !db.prepare('SELECT 1 FROM resources WHERE event_id = ? AND team_id = ?').get(eventId, teamId)) throw new ConflictError('领取资源后才能确认参赛', 409);
  db.exec('BEGIN IMMEDIATE');
  try {
    const stamp = qualified ? now() : null;
    db.prepare('UPDATE teams SET qualified_at = ? WHERE event_id = ? AND id = ?').run(stamp, eventId, teamId);
    audit(db, eventId, qualified ? 'team.qualification.confirmed' : 'team.qualification.revoked', `${team.code} ${qualified ? '确认参赛' : '取消参赛确认'}`, teamId);
    db.exec('COMMIT');
    return { teamId, qualifiedAt: stamp };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function freezeRoster(db, eventId, input = {}) {
  const config = getEventConfig(db, eventId);
  if (!config.features.competition) throw new ConflictError('赛程与积分未启用', 409);
  const rules = config.competition;
  if (tournamentRow(db, eventId)) throw new ConflictError('赛程已生成，不能重新冻结名单', 409);
  if (db.prepare('SELECT 1 FROM competitions WHERE event_id = ?').get(eventId)) throw new ConflictError('参赛名单已冻结，请先解除冻结', 409);
  const qualified = db.prepare('SELECT id, code FROM teams WHERE event_id = ? AND qualified_at IS NOT NULL ORDER BY code').all(eventId);
  let wanted = qualified;
  if (input.teamIds !== undefined) {
    if (!Array.isArray(input.teamIds) || !input.teamIds.length || input.teamIds.some(id => typeof id !== 'string' || !id)) throw new ValidationError('请选择至少一支已确认参赛的队伍');
    const unique = [...new Set(input.teamIds)];
    if (unique.length !== input.teamIds.length) throw new ValidationError('所选参赛队伍不能重复');
    const byId = new Map(qualified.map(team => [team.id, team]));
    if (unique.some(id => !byId.has(id))) throw new ConflictError('只能冻结已确认参赛且当前存在的队伍', 409);
    wanted = qualified.filter(team => unique.includes(team.id));
  }
  if (wanted.length < rules.minTeams || wanted.length > rules.maxTeams) throw new ValidationError(`参赛名单须为 ${rules.minTeams}–${rules.maxTeams} 支已确认参赛的队伍`);
  competitionPlan(rules, wanted.length);
  db.exec('BEGIN IMMEDIATE');
  try {
    const stamp = now();
    db.prepare('INSERT INTO competitions (event_id, frozen_at) VALUES (?, ?)').run(eventId, stamp);
    const insert = db.prepare('INSERT INTO competition_teams (event_id, team_id, position) VALUES (?, ?, ?)');
    wanted.forEach((team, index) => insert.run(eventId, team.id, index + 1));
    audit(db, eventId, 'competition.roster.frozen', `冻结 ${wanted.length} 支队伍：${wanted.map(team => team.code).join('、')}`);
    db.exec('COMMIT');
    return { frozenAt: stamp, frozenTeamIds: wanted.map(team => team.id) };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function unfreezeRoster(db, eventId) {
  if (tournamentRow(db, eventId)) throw new ConflictError('赛程已生成，不能解除冻结；请先作废赛程', 409);
  if (!db.prepare('SELECT 1 FROM competitions WHERE event_id = ?').get(eventId)) throw new ConflictError('参赛名单尚未冻结', 409);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM competition_teams WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM competitions WHERE event_id = ?').run(eventId);
    audit(db, eventId, 'competition.roster.unfrozen', '解除参赛名单冻结');
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

function groupFixtures(db, eventId, groups, createdAt) {
  const insert = db.prepare(`INSERT INTO matches (id, event_id, stage, group_id, round, placement, team_a_id, team_b_id, status, created_at)
    VALUES (?, ?, 'group', ?, ?, '', ?, ?, 'ready', ?)`);
  let totalRounds = 1;
  for (const group of groups) {
    const rotation = [...group.teamIds];
    if (rotation.length % 2 === 1) rotation.push(null);
    for (let round = 1; round < rotation.length; round += 1) {
      for (let index = 0; index < rotation.length / 2; index += 1) {
        const teamA = rotation[index], teamB = rotation[rotation.length - 1 - index];
        if (teamA && teamB) {
          insert.run(randomUUID(), eventId, group.id, round, teamA, teamB, createdAt);
          totalRounds = Math.max(totalRounds, round);
        }
      }
      rotation.splice(1, 0, rotation.pop());
    }
  }
  return totalRounds;
}

export function generateGroups(db, eventId) {
  const config = getEventConfig(db, eventId);
  if (!config.features.competition) throw new ConflictError('赛程与积分未启用', 409);
  const rules = config.competition;
  if (tournamentRow(db, eventId)) throw new ConflictError('已有赛程，请先作废后重建', 409);
  const frozen = db.prepare(`SELECT t.id, t.code FROM competition_teams c JOIN teams t ON t.id = c.team_id AND t.event_id = c.event_id
    WHERE c.event_id = ? ORDER BY c.position`).all(eventId);
  if (frozen.length < rules.minTeams || frozen.length > rules.maxTeams) throw new ConflictError(`请先冻结 ${rules.minTeams}–${rules.maxTeams} 支参赛队伍`, 409);
  const stale = frozen.find(team => !db.prepare('SELECT 1 FROM teams WHERE event_id = ? AND id = ? AND qualified_at IS NOT NULL').get(eventId, team.id));
  if (stale) throw new ConflictError('冻结名单中的队伍已不在参赛确认状态，请解除冻结后重新确认', 409);
  const plan = competitionPlan(rules, frozen.length);
  const groupCount = plan.groupCount;
  const groups = Array.from({ length: groupCount }, (_, index) => ({ id: groupLabel(index), position: index + 1, teamIds: [] }));
  frozen.forEach((team, index) => groups[index % groupCount].teamIds.push(team.id));
  db.exec('BEGIN IMMEDIATE');
  try {
    const createdAt = now();
    db.prepare(`INSERT INTO tournaments (event_id, status, group_count, qualifiers_per_group, current_group_round, total_group_rounds, rules_json, created_at)
      VALUES (?, 'group', ?, ?, 1, 1, ?, ?)`).run(eventId, groupCount, rules.qualifiersPerGroup, JSON.stringify(rules), createdAt);
    const insertGroup = db.prepare('INSERT INTO tournament_groups (event_id, group_id, position) VALUES (?, ?, ?)');
    const insertTeam = db.prepare('INSERT INTO tournament_group_teams (event_id, group_id, team_id, slot) VALUES (?, ?, ?, ?)');
    for (const group of groups) {
      insertGroup.run(eventId, group.id, group.position);
      group.teamIds.forEach((teamId, slot) => insertTeam.run(eventId, group.id, teamId, slot + 1));
    }
    const totalRounds = groupFixtures(db, eventId, groups, createdAt);
    db.prepare('UPDATE tournaments SET total_group_rounds = ? WHERE event_id = ?').run(totalRounds, eventId);
    audit(db, eventId, 'tournament.generated', `${frozen.length} 支队伍分为 ${groupCount} 组，共 ${totalRounds} 轮小组赛`);
    db.exec('COMMIT');
    return publicTournament(db, eventId);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

function scoreValue(value) {
  if (!Number.isInteger(value) || value < 0 || value > 999) throw new ValidationError('比分必须是 0–999 的整数');
  return value;
}

export function recordResult(db, eventId, matchId, input = {}) {
  const scoreA = scoreValue(input.scoreA), scoreB = scoreValue(input.scoreB);
  const match = db.prepare('SELECT * FROM matches WHERE event_id = ? AND id = ?').get(eventId, matchId);
  if (!match) throw new NotFoundError('未找到比赛');
  const tournament = tournamentRow(db, eventId);
  if (!tournament) throw new ConflictError('当前没有进行中的赛程', 409);
  if (match.stage === 'group') {
    if (tournament.status !== 'group' || db.prepare("SELECT 1 FROM matches WHERE event_id = ? AND stage = 'knockout' LIMIT 1").get(eventId)) throw new ConflictError('淘汰赛已生成，小组赛赛果已锁定', 409);
    if (match.round > tournament.currentGroupRound) throw new ConflictError('该轮比赛尚未开放，请先推进到下一轮', 409);
    if (!tournament.rules.allowGroupDraw && scoreA === scoreB) throw new ConflictError('当前规则不允许小组赛平局', 409);
  } else {
    if (tournament.status !== 'knockout') throw new ConflictError('淘汰赛尚未生成', 409);
    if (match.round !== tournament.currentKnockoutRound) throw new ConflictError(match.round < tournament.currentKnockoutRound ? '该轮淘汰赛已锁定' : '该轮淘汰赛尚未开放', 409);
    if (scoreA === scoreB) throw new ConflictError('淘汰赛必须分出胜负', 409);
  }
  const winnerId = scoreA > scoreB ? match.team_a_id : scoreB > scoreA ? match.team_b_id : null;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (match.winner_id && match.winner_id !== winnerId && match.stage === 'knockout') {
      throw new ConflictError('本轮已有后续对阵引用原胜者，请整轮核对后再修改', 409);
    }
    db.prepare('UPDATE matches SET score_a = ?, score_b = ?, status = \'completed\', winner_id = ? WHERE id = ?').run(scoreA, scoreB, winnerId, matchId);
    const codes = teamCodeMap(db, eventId);
    audit(db, eventId, 'match.result.recorded', `${match.stage === 'group' ? match.group_id + ' 组' : '淘汰赛'} ${codes.get(match.team_a_id)?.code} ${scoreA}:${scoreB} ${codes.get(match.team_b_id)?.code}`);
    db.exec('COMMIT');
    return { matchId, status: 'completed' };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function advanceGroupRound(db, eventId) {
  const tournament = tournamentRow(db, eventId);
  if (!tournament || tournament.status !== 'group') throw new ConflictError('当前没有进行中的小组赛', 409);
  const matches = matchRows(db, eventId).filter(match => match.stage === 'group' && match.round === tournament.currentGroupRound);
  if (!matches.length || matches.some(match => match.status !== 'completed')) throw new ConflictError(`第 ${tournament.currentGroupRound} 轮仍有未完成比赛，不能进入下一轮`, 409);
  if (tournament.currentGroupRound >= tournament.totalGroupRounds) throw new ConflictError('小组赛全部完成，请生成淘汰赛', 409);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE tournaments SET current_group_round = current_group_round + 1 WHERE event_id = ?').run(eventId);
    audit(db, eventId, 'tournament.group.round.advanced', `小组赛第 ${tournament.currentGroupRound} 轮完成，进入第 ${tournament.currentGroupRound + 1} 轮`);
    db.exec('COMMIT');
    return publicTournament(db, eventId);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function generateKnockout(db, eventId) {
  const tournament = tournamentRow(db, eventId);
  if (!tournament || tournament.status !== 'group') throw new ConflictError('请先生成并完成小组赛', 409);
  if (db.prepare("SELECT 1 FROM matches WHERE event_id = ? AND stage = 'knockout' LIMIT 1").get(eventId)) throw new ConflictError('淘汰赛已生成', 409);
  const allMatches = matchRows(db, eventId);
  if (allMatches.some(match => match.stage === 'group' && match.status !== 'completed')) throw new ConflictError('请先录入全部小组赛结果', 409);
  const frozenCount = db.prepare('SELECT count(*) AS n FROM competition_teams WHERE event_id = ?').get(eventId).n;
  const plan = competitionPlan(tournament.rules, frozenCount);
  if (tournament.groupCount !== plan.groupCount || tournament.qualifiersPerGroup !== plan.qualifiersPerGroup) {
    throw new ConflictError('赛程的分组规则快照不一致，请作废赛程后重新生成', 409);
  }
  const codes = teamCodeMap(db, eventId);
  const qualifiers = [];
  const groups = groupRows(db, eventId);
  for (const groupId of [...new Set(groups.map(row => row.id))]) {
    qualifiers.push(...standingsFor(db, eventId, tournament, groupId, codes).slice(0, tournament.qualifiersPerGroup).map(row => row.teamId));
  }
  if (qualifiers.length !== plan.totalQualifiers) throw new ConflictError('晋级队伍数量与规则不一致，请核对小组赛结果', 409);
  let bracketSize = 1; while (bracketSize < qualifiers.length) bracketSize *= 2;
  if (bracketSize !== qualifiers.length) throw new ConflictError('晋级队伍数量不足以生成完整淘汰赛', 409);
  const seeds = [...qualifiers];
  const totalRounds = Math.max(1, Math.log2(bracketSize));
  db.exec('BEGIN IMMEDIATE');
  try {
    const createdAt = now();
    const insert = db.prepare(`INSERT INTO matches (id, event_id, stage, round, placement, team_a_id, team_b_id, status, created_at)
      VALUES (?, ?, 'knockout', 1, ?, ?, ?, 'ready', ?)`);
    for (let index = 0; index < bracketSize / 2; index += 1) {
      insert.run(randomUUID(), eventId, totalRounds === 1 ? 'final' : '', seeds[index], seeds[bracketSize - 1 - index], createdAt);
    }
    db.prepare('UPDATE tournaments SET status = \'knockout\', current_knockout_round = 1, total_knockout_rounds = ? WHERE event_id = ?').run(totalRounds, eventId);
    audit(db, eventId, 'tournament.knockout.generated', `生成 ${qualifiers.length} 支队伍的淘汰赛首轮`);
    db.exec('COMMIT');
    return publicTournament(db, eventId);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function advanceKnockoutRound(db, eventId) {
  const tournament = tournamentRow(db, eventId);
  if (!tournament || tournament.status !== 'knockout') throw new ConflictError('当前没有进行中的淘汰赛', 409);
  const current = tournament.currentKnockoutRound, total = tournament.totalKnockoutRounds;
  const matches = matchRows(db, eventId).filter(match => match.stage === 'knockout' && match.round === current);
  if (!matches.length || matches.some(match => match.status !== 'completed' || !match.winnerId)) throw new ConflictError(`淘汰赛第 ${current} 轮仍有未完成比赛，不能推进`, 409);
  if (current >= total) throw new ConflictError('淘汰赛已全部完成', 409);
  const nextRound = current + 1;
  const createdAt = now();
  db.exec('BEGIN IMMEDIATE');
  try {
    const insert = db.prepare(`INSERT INTO matches (id, event_id, stage, round, placement, team_a_id, team_b_id, source_a_id, source_b_id, source_a_outcome, source_b_outcome, status, created_at)
      VALUES (?, ?, 'knockout', ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?)`);
    if (nextRound === total && matches.length === 2) {
      insert.run(randomUUID(), eventId, nextRound, 'final', matches[0].winnerId, matches[1].winnerId, matches[0].id, matches[1].id, 'winner', 'winner', createdAt);
      if (tournament.rules.thirdPlace && matches[0].teamAId && matches[0].teamBId && matches[1].teamAId && matches[1].teamBId) {
        const loser = match => match.winnerId === match.teamAId ? match.teamBId : match.teamAId;
        insert.run(randomUUID(), eventId, nextRound, 'third_place', loser(matches[0]), loser(matches[1]), matches[0].id, matches[1].id, 'loser', 'loser', createdAt);
      }
    } else {
      for (let index = 0; index < matches.length; index += 2) {
        if (!matches[index + 1]) throw new ConflictError('当前轮次对阵不足以生成下一轮', 409);
        insert.run(randomUUID(), eventId, nextRound, '', matches[index].winnerId, matches[index + 1].winnerId, matches[index].id, matches[index + 1].id, 'winner', 'winner', createdAt);
      }
    }
    db.prepare('UPDATE tournaments SET current_knockout_round = ? WHERE event_id = ?').run(nextRound, eventId);
    audit(db, eventId, 'tournament.knockout.round.advanced', `淘汰赛第 ${current} 轮完成，进入第 ${nextRound} 轮`);
    db.exec('COMMIT');
    return publicTournament(db, eventId);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function voidTournament(db, eventId, reason = '') {
  const tournament = tournamentRow(db, eventId);
  if (!tournament) throw new ConflictError('当前没有赛程', 409);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM matches WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM tournament_group_teams WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM tournament_groups WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM tournaments WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM competition_teams WHERE event_id = ?').run(eventId);
    db.prepare('DELETE FROM competitions WHERE event_id = ?').run(eventId);
    audit(db, eventId, 'tournament.voided', `作废赛程并解除名单冻结${reason ? `：${String(reason).slice(0, 120)}` : ''}`);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
