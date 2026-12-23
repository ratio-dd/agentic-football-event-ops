import { randomUUID } from 'node:crypto';
export const DEFAULT_EVENT_ID = 'afc-workbench-mvp';

export function seedEvent(db, { name = process.env.EVENT_NAME, tutorialUrl = process.env.TUTORIAL_URL } = {}) {
  if (tutorialUrl) {
    const url = new URL(tutorialUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('教程链接必须是 HTTP 或 HTTPS 地址');
  }
  db.prepare('INSERT OR IGNORE INTO events (id, name, tutorial_url, created_at) VALUES (?, ?, ?, ?)')
    .run(DEFAULT_EVENT_ID, name || 'Agentic Football', tutorialUrl || '', new Date().toISOString());
  if (name !== undefined) db.prepare('UPDATE events SET name = ? WHERE id = ?').run(name, DEFAULT_EVENT_ID);
  // Tutorial is seeded only on creation; staff changes must survive restarts.
  db.prepare('INSERT OR IGNORE INTO workshops (id, event_id, position) VALUES (?, ?, 1)').run(`${DEFAULT_EVENT_ID}:workshop-1`, DEFAULT_EVENT_ID);
  return DEFAULT_EVENT_ID;
}
export function nextTeamCode() { return `SOLO-${randomUUID().slice(0, 8).toUpperCase()}`; }
