import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from './errors.js';
import { nextTeamCode } from '../db/seed.js';
import { claimResourceWithinTransaction, resourceForTeam } from './resource.js';
import { getEventConfig } from '../config/event-config.js';

export function teamView(db, eventId, teamId) {
  const team = db.prepare('SELECT id, code, qualified_at AS qualifiedAt, created_at AS createdAt FROM teams WHERE id = ? AND event_id = ?').get(teamId, eventId);
  if (!team) return null;
  const members = db.prepare(`SELECT id, email, completed_at AS completedAt FROM participants
    WHERE event_id = ? AND team_id = ? ORDER BY created_at, id`).all(eventId, teamId);
  return { ...team, members, resource: resourceForTeam(db, eventId, teamId) };
}

export function listTeams(db, eventId) {
  return db.prepare('SELECT id FROM teams WHERE event_id = ? ORDER BY created_at, code').all(eventId)
    .map(({ id }) => teamView(db, eventId, id));
}

export function recentTeamAudit(db, eventId, limit = 20) {
  return db.prepare(`SELECT action, team_id AS teamId, detail, created_at AS createdAt
    FROM audit_log WHERE event_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(eventId, limit);
}

function memberIds(value) {
  if (!Array.isArray(value) || !value.length || value.length > 500 || value.some(id => typeof id !== 'string' || !id)) {
    throw new ValidationError('请至少选择一名参与者');
  }
  const unique = [...new Set(value)];
  if (unique.length !== value.length) throw new ValidationError('所选参与者不能重复');
  return unique;
}

function requireTeam(db, eventId, teamId) {
  const team = teamView(db, eventId, teamId);
  if (!team) throw new NotFoundError('未找到队伍');
  return team;
}

function ensureTeamsUnlocked(db, eventId, teamIds) {
  for (const teamId of teamIds) {
    if (!teamId) continue;
    if (db.prepare('SELECT 1 FROM competition_teams WHERE event_id = ? AND team_id = ?').get(eventId, teamId)) {
      throw new ConflictError('该队已在冻结参赛名单中；请先解除冻结或作废赛程', 409);
    }
  }
}

function requireSourceMembers(db, eventId, teamId, ids) {
  const team = requireTeam(db, eventId, teamId);
  const memberSet = new Set(team.members.map(member => member.id));
  if (ids.some(id => !memberSet.has(id))) throw new ConflictError('所选参与者不在该队伍中，请刷新后重试');
  return team;
}

function createTeam(db, eventId) {
  const id = randomUUID();
  db.prepare('INSERT INTO teams (id, event_id, code, created_at) VALUES (?, ?, ?, ?)')
    .run(id, eventId, nextTeamCode(db, eventId), new Date().toISOString());
  return { id };
}

function releaseTeamResource(db, eventId, teamId) {
  const resource = db.prepare('SELECT id, game_portal_code AS gamePortalCode FROM resources WHERE event_id = ? AND team_id = ?').get(eventId, teamId);
  if (!resource) return null;
  db.prepare('UPDATE resources SET team_id = NULL, assigned_at = NULL WHERE id = ?').run(resource.id);
  return resource.gamePortalCode;
}

function audit(db, eventId, action, teamId, detail) {
  db.prepare('INSERT INTO audit_log (id, event_id, action, team_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), eventId, action, teamId, detail, new Date().toISOString());
}

export function moveTeamMembers(db, eventId, sourceTeamId, input = {}) {
  const ids = memberIds(input.memberIds);
  if (typeof input.targetTeamId !== 'string' || !input.targetTeamId) throw new ValidationError('请选择目标队伍');
  if (input.targetTeamId === sourceTeamId) throw new ValidationError('目标队伍不能与原队伍相同');
  db.exec('BEGIN IMMEDIATE');
  try {
    const source = requireSourceMembers(db, eventId, sourceTeamId, ids);
    const target = requireTeam(db, eventId, input.targetTeamId);
    ensureTeamsUnlocked(db, eventId, [source.id, target.id]);
    const remaining = source.members.length - ids.length;
    const update = db.prepare('UPDATE participants SET team_id = ? WHERE event_id = ? AND team_id = ? AND id = ?');
    for (const id of ids) {
      if (update.run(target.id, eventId, source.id, id).changes !== 1) throw new ConflictError('队伍成员正在变化，请刷新后重试');
    }
    let releasedCode = null;
    if (remaining === 0) {
      releasedCode = releaseTeamResource(db, eventId, source.id);
      db.prepare('DELETE FROM teams WHERE id = ? AND event_id = ?').run(source.id, eventId);
    }
    const beforeClaim = resourceForTeam(db, eventId, target.id);
    const claimed = claimResourceWithinTransaction(db, eventId, target.id);
    const labels = getEventConfig(db, eventId).labels;
    const details = [`移动 ${ids.length} 人到 ${target.code}`];
    if (releasedCode) details.push(`当地队伍清空，${labels.teamCode} ${releasedCode} 已释放回库存`);
    if (!beforeClaim && claimed) details.push(`目标队伍领取 ${labels.teamCode} ${claimed.gamePortalCode}`);
    audit(db, eventId, releasedCode ? 'team.merge' : 'team.member.move', target.id, details.join('；'));
    db.exec('COMMIT');
    return {
      sourceTeam: remaining === 0 ? null : teamView(db, eventId, source.id),
      targetTeam: teamView(db, eventId, target.id),
      releasedCode,
      targetClaimedCode: !beforeClaim && claimed ? claimed.gamePortalCode : null,
    };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function splitTeamMembers(db, eventId, sourceTeamId, input = {}) {
  const ids = memberIds(input.memberIds);
  db.exec('BEGIN IMMEDIATE');
  try {
    const source = requireSourceMembers(db, eventId, sourceTeamId, ids);
    ensureTeamsUnlocked(db, eventId, [source.id]);
    if (source.members.length - ids.length < 1) throw new ValidationError('请至少保留 1 名成员在原队伍；如需全部拆开请使用拆为单人队');
    const created = createTeam(db, eventId);
    const update = db.prepare('UPDATE participants SET team_id = ? WHERE event_id = ? AND team_id = ? AND id = ?');
    for (const id of ids) {
      if (update.run(created.id, eventId, source.id, id).changes !== 1) throw new ConflictError('队伍成员正在变化，请刷新后重试');
    }
    const claimed = claimResourceWithinTransaction(db, eventId, created.id);
    const labels = getEventConfig(db, eventId).labels;
    audit(db, eventId, 'team.split', created.id, `从 ${source.code} 拆出 ${ids.length} 人组建新队伍${claimed ? `，领取 ${labels.teamCode} ${claimed.gamePortalCode}` : `，库存暂无可领取的 ${labels.teamCode}`}`);
    db.exec('COMMIT');
    return { sourceTeam: teamView(db, eventId, source.id), newTeam: teamView(db, eventId, created.id), claimedCode: claimed?.gamePortalCode || null };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function dissolveTeam(db, eventId, sourceTeamId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const source = requireTeam(db, eventId, sourceTeamId);
    ensureTeamsUnlocked(db, eventId, [source.id]);
    if (source.members.length <= 1) throw new ValidationError('单人队伍无需拆分');
    const keep = source.members[0];
    const moveOut = source.members.slice(1);
    const update = db.prepare('UPDATE participants SET team_id = ? WHERE event_id = ? AND team_id = ? AND id = ?');
    const newTeams = [];
    let claimedCount = 0;
    for (const member of moveOut) {
      const created = createTeam(db, eventId);
      if (update.run(created.id, eventId, source.id, member.id).changes !== 1) throw new ConflictError('队伍成员正在变化，请刷新后重试');
      if (claimResourceWithinTransaction(db, eventId, created.id)) claimedCount++;
      newTeams.push(teamView(db, eventId, created.id));
    }
    audit(db, eventId, 'team.dissolve', source.id, `${source.code} 拆为单人队：保留 ${keep.email}，另建 ${moveOut.length} 支队伍，领取 ${claimedCount} 份资源`);
    db.exec('COMMIT');
    return { keptTeam: teamView(db, eventId, source.id), newTeams, claimedCount };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
