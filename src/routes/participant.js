import { AuthenticationError } from '../domain/errors.js';
import { participantById } from '../domain/participant.js';
import { claimResource, resourceForTeam } from '../domain/resource.js';
import { eventView } from '../domain/event.js';
import { participantCompetitionView } from '../domain/competition.js';
export { eventView };
export function participantEventView(db, eventId, participantId) {
  const participant = participantById(db, eventId, participantId);
  if (!participant) throw new AuthenticationError('请重新验证邮箱');
  const team = db.prepare('SELECT id, code FROM teams WHERE id = ? AND event_id = ?').get(participant.teamId, eventId);
  const teamView = { ...team, members: db.prepare('SELECT email FROM participants WHERE event_id = ? AND team_id = ? ORDER BY created_at, id').all(eventId, team.id) };
  return { role: 'participant', event: eventView(db, eventId), participant, team: teamView, resource: resourceForTeam(db, eventId, team.id), competition: participantCompetitionView(db, eventId, team.id) };
}
export function participantRoutes({ db, eventId, sessions, request, method, pathname }) {
  if (method === 'POST' && pathname === '/api/me/resource') {
    const session = sessions.require(request, 'participant');
    const participant = participantById(db, eventId, session.participantId);
    if (!participant) throw new AuthenticationError('请重新验证邮箱');
    claimResource(db, eventId, participant.teamId);
    return { status: 200, data: participantEventView(db, eventId, participant.id) };
  }
  return null;
}
