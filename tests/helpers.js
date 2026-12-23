import { once } from 'node:events';
import { createApp } from '../src/server.js';
import { openDatabase } from '../src/db/sqlite.js';
import { DEFAULT_EVENT_ID } from '../src/db/seed.js';
import { createDemoOtp } from '../src/auth/otp.js';
import { eventView, updateEventResources } from '../src/domain/event.js';
import { importResourcesCsv } from '../src/domain/resource.js';
export const eventId = DEFAULT_EVENT_ID;
export const header = 'workshop_url,team_code';
export const defaultWorkshopUrl = 'https://workshop.example.test/event';
export function row(id = 'r1', code = `TEAM-${id}`, url = defaultWorkshopUrl) { return `"${url.replaceAll('"', '""')}","${code.replaceAll('"', '""')}"`; }
export function csvFor(codes, url = defaultWorkshopUrl) { return [header, ...codes.map(code => row('', code, url))].join('\n'); }
export function configureEvent(db) { return updateEventResources(db, eventId, { workshops: [{ id: eventView(db, eventId).workshops[0].id, workshopUrl: 'https://workshop.example.test/event', workshopCode: 'EVENT-1' }], gamePortalUrl: 'https://portal.example.test/' }); }
export function seedResources(db, count = 2) { configureEvent(db); return importResourcesCsv(db, eventId, [header, ...Array.from({ length: count }, (_, i) => row(`r${i + 1}`))].join('\n')); }
export async function harness(t, options = {}) {
  const db = options.db || openDatabase(':memory:');
  if (!options.unconfigured) configureEvent(db);
  const server = createApp({ db, otp: createDemoOtp({ cooldownMs: 0 }), adminPassword: 'staff-test', ...options });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  let closed = false;
  async function close() { if (closed) return; closed = true; await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); if (!options.db) db.close(); }
  t.after(close);
  const base = `http://127.0.0.1:${server.address().port}`;
  function client(initialCookie = '') {
    let cookie = initialCookie;
    return {
      get cookie() { return cookie; },
      async call(path, data, headers = {}) {
        const res = await fetch(base + path, { method: data === undefined ? 'GET' : 'POST', headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), cookie, ...headers }, body: data === undefined ? undefined : JSON.stringify(data) });
        if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
        return { status: res.status, data: res.status === 204 ? null : await res.json(), headers: res.headers };
      },
      async login(email) {
        const requested = await this.call('/api/auth/otp/request', { email });
        if (requested.status !== 200) throw new Error(JSON.stringify(requested.data));
        return this.call('/api/auth/otp/verify', { challengeId: requested.data.challengeId, code: requested.data.demoCode });
      },
      async staff() { return this.call('/api/auth/login', { role: 'admin', password: 'staff-test' }); },
    };
  }
  return { db, base, server, client, close };
}
