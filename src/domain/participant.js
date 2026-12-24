import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from './errors.js';
import { nextTeamCode } from '../db/seed.js';

export function normalizeEmail(email) {
  if (typeof email !== 'string') throw new ValidationError('请输入邮箱');
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new ValidationError('请输入有效的邮箱地址');
  return normalized;
}
export function participantById(db, eventId, id) {
  return db.prepare(`SELECT id, event_id AS eventId, team_id AS teamId, email,
    completed_at AS completedAt, created_at AS createdAt FROM participants WHERE event_id = ? AND id = ?`).get(eventId, id);
}
// Routes decide whether email ownership is verified (Cognito) or self-reported
// (the explicitly enabled event fallback). This module only enforces ownership rows.
export function ensureParticipant(db, { eventId, email: rawEmail }) {
  const email = normalizeEmail(rawEmail);
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('SELECT id FROM events WHERE id = ?').get(eventId)) throw new NotFoundError('活动不存在');
    let participant = db.prepare('SELECT id FROM participants WHERE event_id = ? AND email = ?').get(eventId, email);
    if (!participant) {
      const now = new Date().toISOString(), teamId = randomUUID(), id = randomUUID();
      db.prepare('INSERT INTO teams (id, event_id, code, created_at) VALUES (?, ?, ?, ?)').run(teamId, eventId, nextTeamCode(db, eventId), now);
      db.prepare('INSERT INTO participants (id, event_id, team_id, email, created_at) VALUES (?, ?, ?, ?, ?)').run(id, eventId, teamId, email, now);
      participant = { id };
    }
    db.exec('COMMIT');
    return participantById(db, eventId, participant.id);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function setCompletion(db, eventId, id, completed) {
  if (typeof completed !== 'boolean') throw new ValidationError('请明确设置完成或未完成');
  const participant = participantById(db, eventId, id);
  if (!participant) throw new NotFoundError('未找到参与者');
  if (completed && !db.prepare('SELECT id FROM resources WHERE event_id = ? AND team_id = ?').get(eventId, participant.teamId)) {
    throw new ConflictError('领取资源后才可确认完成');
  }
  db.prepare('UPDATE participants SET completed_at = ? WHERE event_id = ? AND id = ?')
    .run(completed ? participant.completedAt || new Date().toISOString() : null, eventId, id);
  return participantById(db, eventId, id);
}
