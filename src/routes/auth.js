import { timingSafeEqual } from 'node:crypto';
import { ensureParticipant } from '../domain/participant.js';
import { claimResource } from '../domain/resource.js';
import { AuthenticationError, DomainError } from '../domain/errors.js';
import { participantEventView } from './participant.js';
import { getEventConfig, publicConfig } from '../config/event-config.js';

export async function authRoutes({ db, eventId, otp, emailEntry, authMode, sessions, adminPassword, request, response, method, pathname, body }) {
  if (method === 'GET' && pathname === '/api/config') {
    const config = getEventConfig(db, eventId);
    return { status: 200, data: { event: { name: config.brand.name }, authMode, config: publicConfig(config) } };
  }
  if (!emailEntry && method === 'POST' && pathname === '/api/auth/otp/request') return { status: 200, data: await otp.request(body.email) };
  if (method === 'POST' && ((emailEntry && pathname === '/api/auth/email') || (!emailEntry && pathname === '/api/auth/otp/verify'))) {
    const email = emailEntry ? body.email : (await otp.verify(body.challengeId, body.code)).verifiedEmail;
    const participant = ensureParticipant(db, { eventId, email });
    sessions.create(request, response, { role: 'participant', participantId: participant.id });
    try { claimResource(db, eventId, participant.teamId); }
    catch { throw new DomainError('暂时无法获取资源，请重试', 503, 'ALLOCATION_RETRY'); }
    return { status: 200, data: participantEventView(db, eventId, participant.id) };
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    const supplied = typeof body.password === 'string' ? Buffer.from(body.password) : Buffer.alloc(0);
    const expected = Buffer.from(adminPassword || '');
    if (body.role !== 'admin' || !expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new AuthenticationError('后台密码不正确');
    }
    sessions.create(request, response, { role: 'admin' });
    return { status: 200, data: { role: 'admin' } };
  }
  if (method === 'POST' && pathname === '/api/auth/logout') { sessions.clear(request, response); return { status: 204 }; }
  if (method === 'GET' && pathname === '/api/me') {
    const session = sessions.require(request);
    return { status: 200, data: session.role === 'admin' ? { role: 'admin' } : participantEventView(db, eventId, session.participantId) };
  }
  return null;
}
