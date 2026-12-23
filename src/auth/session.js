import { randomUUID } from 'node:crypto';
import { AuthenticationError, ForbiddenError } from '../domain/errors.js';
const COOKIE = 'afc_session';
function cookieId(request) {
  const pair = (request.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`));
  return pair?.slice(COOKIE.length + 1);
}
export function createSessionStore({ now = Date.now, ttlMs = 8 * 60 * 60 * 1000, secure = false, path = '/' } = {}) {
  const sessions = new Map();
  const cookie = value => `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=${path}${secure ? '; Secure' : ''}`;
  return {
    create(request, response, identity) {
      sessions.delete(cookieId(request));
      for (const [id, entry] of sessions) if (entry.expiresAt <= now()) sessions.delete(id);
      const id = randomUUID();
      sessions.set(id, { ...identity, expiresAt: now() + ttlMs });
      response.setHeader('Set-Cookie', `${cookie(id)}; Max-Age=${Math.floor(ttlMs / 1000)}`);
    },
    get(request) {
      const id = cookieId(request), session = sessions.get(id);
      if (session && session.expiresAt > now()) return session;
      sessions.delete(id); return null;
    },
    require(request, role) {
      const session = this.get(request);
      if (!session) throw new AuthenticationError('登录已过期，请重新登录');
      if (role && session.role !== role) throw new ForbiddenError('没有此操作权限');
      return session;
    },
    clear(request, response) {
      sessions.delete(cookieId(request));
      response.setHeader('Set-Cookie', `${cookie('')}; Max-Age=0`);
    },
  };
}
