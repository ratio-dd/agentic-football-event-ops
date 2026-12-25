import { defaultEventConfig } from '../config/event-config.js';
export const DEFAULT_EVENT_ID = 'afc-workbench-mvp';

export function seedEvent(db, { name = process.env.EVENT_NAME, tutorialUrl = process.env.TUTORIAL_URL } = {}) {
  if (tutorialUrl) {
    const url = new URL(tutorialUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('教程链接必须是 HTTP 或 HTTPS 地址');
  }
  db.prepare('INSERT OR IGNORE INTO events (id, name, tutorial_url, created_at) VALUES (?, ?, ?, ?)')
    .run(DEFAULT_EVENT_ID, name || defaultEventConfig().brand.name, tutorialUrl || '', new Date().toISOString());
  // Event name and tutorial are seeded only on creation; staff changes and config updates must survive restarts.
  db.prepare('INSERT OR IGNORE INTO workshops (id, event_id, position) VALUES (?, ?, 1)').run(`${DEFAULT_EVENT_ID}:workshop-1`, DEFAULT_EVENT_ID);
  return DEFAULT_EVENT_ID;
}
export function nextTeamCode(db, eventId) {
  const row = db.prepare('SELECT next_team_seq AS next FROM events WHERE id = ?').get(eventId);
  let next = row?.next || 1;
  const exists = db.prepare('SELECT 1 FROM teams WHERE event_id = ? AND code = ?');
  let code;
  do {
    code = `T-${String(next).padStart(3, '0')}`;
    next += 1;
  } while (exists.get(eventId, code));
  db.prepare('UPDATE events SET next_team_seq = ? WHERE id = ?').run(next, eventId);
  return code;
}
