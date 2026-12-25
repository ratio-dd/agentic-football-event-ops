import { publicTournament } from '../domain/competition.js';
import { getEventConfig, publicConfig } from '../config/event-config.js';
import { NotFoundError } from '../domain/errors.js';

export function displayView(db, eventId) {
  const config = getEventConfig(db, eventId);
  if (!config.features.display) throw new NotFoundError('公开大屏未启用');
  return { event: { name: config.brand.name }, tournament: publicTournament(db, eventId), config: publicConfig(config) };
}

export function displayRoutes({ db, eventId, method, pathname }) {
  if (method === 'GET' && pathname === '/api/display') return { status: 200, data: displayView(db, eventId) };
  return null;
}
