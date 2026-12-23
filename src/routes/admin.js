import { participantById, setCompletion } from '../domain/participant.js';
import { importResourcesCsv, resourceView, resourceInventory } from '../domain/resource.js';
import { eventView, updateEventResources } from '../domain/event.js';
export function adminState(db, eventId) {
  const event = eventView(db, eventId);
  const resources = new Map(db.prepare('SELECT * FROM resources WHERE event_id = ? AND team_id IS NOT NULL').all(eventId).map(row => [row.team_id, resourceView(row, event)]));
  const participants = db.prepare('SELECT id FROM participants WHERE event_id = ? ORDER BY created_at, id').all(eventId)
    .map(({ id }) => { const participant = participantById(db, eventId, id); return { ...participant, resource: resources.get(participant.teamId) || null }; });
  return { event, inventory: resourceInventory(db, eventId), participants };
}
export function adminRoutes({ db, eventId, sessions, request, method, pathname, body }) {
  if (!pathname.startsWith('/api/admin/')) return null;
  sessions.require(request, 'admin');
  if (method === 'POST' && pathname === '/api/admin/event') return { status: 200, data: { event: updateEventResources(db, eventId, body) } };
  if (method === 'GET' && pathname === '/api/admin/state') return { status: 200, data: adminState(db, eventId) };
  if (method === 'POST' && pathname === '/api/admin/resources/import') return { status: 200, data: importResourcesCsv(db, eventId, body.csv) };
  const completion = pathname.match(/^\/api\/admin\/participants\/([^/]+)\/completion$/);
  if (method === 'POST' && completion) {
    const participant = setCompletion(db, eventId, decodeURIComponent(completion[1]), body.completed);
    return { status: 200, data: { participant } };
  }
  return null;
}
