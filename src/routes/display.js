import { publicTournament } from '../domain/competition.js';

export function displayView(db, eventId) {
  const event = db.prepare('SELECT name FROM events WHERE id = ?').get(eventId);
  if (!event) return { event: { name: 'Agentic Football' }, tournament: null };
  return { event: { name: event.name }, tournament: publicTournament(db, eventId) };
}

export function displayRoutes({ db, eventId, method, pathname }) {
  if (method === 'GET' && pathname === '/api/display') return { status: 200, data: displayView(db, eventId) };
  return null;
}
