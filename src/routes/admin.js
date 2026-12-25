import { participantById, setCompletion } from '../domain/participant.js';
import { importResourcesCsv, resourceView, resourceInventory } from '../domain/resource.js';
import { eventView, updateEventResources } from '../domain/event.js';
import { listTeams, recentTeamAudit, moveTeamMembers, splitTeamMembers, dissolveTeam } from '../domain/team.js';
import { advanceGroupRound, advanceKnockoutRound, competitionView, freezeRoster, generateGroups, generateKnockout, recordResult, setQualification, unfreezeRoster, voidTournament } from '../domain/competition.js';
import { getEventConfig, publicConfig, resetEventConfig, updateEventConfig } from '../config/event-config.js';
import { ConflictError } from '../domain/errors.js';
function requireFeature(db, eventId, feature, message) {
  if (!getEventConfig(db, eventId).features[feature]) throw new ConflictError(message, 409);
}
export function adminState(db, eventId) {
  const event = eventView(db, eventId);
  const resources = new Map(db.prepare('SELECT * FROM resources WHERE event_id = ? AND team_id IS NOT NULL').all(eventId).map(row => [row.team_id, resourceView(row, event)]));
  const participants = db.prepare('SELECT id FROM participants WHERE event_id = ? ORDER BY created_at, id').all(eventId)
    .map(({ id }) => { const participant = participantById(db, eventId, id); return { ...participant, resource: resources.get(participant.teamId) || null }; });
  return { event, config: publicConfig(getEventConfig(db, eventId)), inventory: resourceInventory(db, eventId), participants, teams: listTeams(db, eventId), teamAudit: recentTeamAudit(db, eventId), competition: competitionView(db, eventId) };
}
export function adminRoutes({ db, eventId, sessions, request, method, pathname, body }) {
  if (!pathname.startsWith('/api/admin/')) return null;
  sessions.require(request, 'admin');
  if (method === 'POST' && pathname === '/api/admin/event') return { status: 200, data: { event: updateEventResources(db, eventId, body) } };
  if (method === 'POST' && pathname === '/api/admin/event/config') return { status: 200, data: { config: updateEventConfig(db, eventId, body.config && typeof body.config === 'object' ? body.config : body) } };
  if (method === 'POST' && pathname === '/api/admin/event/config/reset') return { status: 200, data: { config: resetEventConfig(db, eventId) } };
  if (method === 'GET' && pathname === '/api/admin/state') return { status: 200, data: adminState(db, eventId) };
  if (method === 'POST' && pathname === '/api/admin/resources/import') return { status: 200, data: importResourcesCsv(db, eventId, body.csv) };
  const completion = pathname.match(/^\/api\/admin\/participants\/([^/]+)\/completion$/);
  if (method === 'POST' && completion) {
    const participant = setCompletion(db, eventId, decodeURIComponent(completion[1]), body.completed);
    return { status: 200, data: { participant } };
  }
  const move = pathname.match(/^\/api\/admin\/teams\/([^/]+)\/move$/);
  if (method === 'POST' && move) { requireFeature(db, eventId, 'teamGrouping', '组队管理未启用'); return { status: 200, data: moveTeamMembers(db, eventId, decodeURIComponent(move[1]), body) }; }
  const split = pathname.match(/^\/api\/admin\/teams\/([^/]+)\/split$/);
  if (method === 'POST' && split) { requireFeature(db, eventId, 'teamGrouping', '组队管理未启用'); return { status: 200, data: splitTeamMembers(db, eventId, decodeURIComponent(split[1]), body) }; }
  const dissolve = pathname.match(/^\/api\/admin\/teams\/([^/]+)\/dissolve$/);
  if (method === 'POST' && dissolve) { requireFeature(db, eventId, 'teamGrouping', '组队管理未启用'); return { status: 200, data: dissolveTeam(db, eventId, decodeURIComponent(dissolve[1])) }; }
  const qualification = pathname.match(/^\/api\/admin\/teams\/([^/]+)\/qualification$/);
  if (method === 'POST' && qualification) { requireFeature(db, eventId, 'competition', '赛程与积分未启用'); return { status: 200, data: setQualification(db, eventId, decodeURIComponent(qualification[1]), body.qualified) }; }
  if (pathname.startsWith('/api/admin/competition/')) requireFeature(db, eventId, 'competition', '赛程与积分未启用');
  if (method === 'POST' && pathname === '/api/admin/competition/freeze') return { status: 200, data: freezeRoster(db, eventId, body) };
  if (method === 'POST' && pathname === '/api/admin/competition/unfreeze') { unfreezeRoster(db, eventId); return { status: 200, data: { frozenAt: null } }; }
  if (method === 'POST' && pathname === '/api/admin/competition/generate') return { status: 200, data: { tournament: generateGroups(db, eventId) } };
  const result = pathname.match(/^\/api\/admin\/competition\/matches\/([^/]+)\/result$/);
  if (method === 'POST' && result) return { status: 200, data: recordResult(db, eventId, decodeURIComponent(result[1]), body) };
  if (method === 'POST' && pathname === '/api/admin/competition/advance-group-round') return { status: 200, data: { tournament: advanceGroupRound(db, eventId) } };
  if (method === 'POST' && pathname === '/api/admin/competition/knockout') return { status: 200, data: { tournament: generateKnockout(db, eventId) } };
  if (method === 'POST' && pathname === '/api/admin/competition/advance-knockout-round') return { status: 200, data: { tournament: advanceKnockoutRound(db, eventId) } };
  if (method === 'POST' && pathname === '/api/admin/competition/void') { voidTournament(db, eventId, body.reason); return { status: 200, data: { tournament: null } }; }
  return null;
}
