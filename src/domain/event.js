import { ConflictError, NotFoundError, ValidationError } from './errors.js';
import { getEventConfig } from '../config/event-config.js';
import { withTransaction } from '../db/transaction.js';

export function eventView(db, eventId) {
  const config = getEventConfig(db, eventId);
  const row = db.prepare('SELECT id, name, tutorial_url AS tutorialUrl, game_portal_url AS gamePortalUrl FROM events WHERE id = ?').get(eventId);
  if (!row) throw new NotFoundError('活动不存在');
  const event = { ...row, name: config.brand.name };
  const workshops = db.prepare('SELECT id, position, url AS workshopUrl, code AS workshopCode FROM workshops WHERE event_id = ? ORDER BY position').all(eventId)
    .map(workshop => ({ ...workshop, label: `${config.labels.workshop} ${workshop.position}` }));
  return { ...event, workshops, resourcesReady: Boolean(event.gamePortalUrl && workshops.some(w => w.workshopUrl)) };
}
export function urlField(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) throw new ValidationError(`${label} 必须是完整的 HTTP 或 HTTPS 地址`);
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.href;
  } catch { throw new ValidationError(`${label} 必须是完整的 HTTP 或 HTTPS 地址`); }
}
export function updateEventResources(db, eventId, input) {
  return withTransaction(db, () => updateEventResourcesWithinTransaction(db, eventId, input));
}
export function updateEventResourcesWithinTransaction(db, eventId, input) {
  const labels = getEventConfig(db, eventId).labels;
  const tutorialUrl = input.tutorialUrl === undefined ? undefined : typeof input.tutorialUrl === 'string' && !input.tutorialUrl.trim() ? '' : urlField(input.tutorialUrl, `${labels.tutorial} URL`);
  const gamePortalUrl = urlField(input.gamePortalUrl, `${labels.portal} URL`);
  if (!Array.isArray(input.workshops) || !input.workshops.length) throw new ValidationError(`请配置至少一个 ${labels.workshop} 入口；如页面尚未更新，请刷新后重试`);
  const records = input.workshops.map(workshop => {
    if (!workshop || typeof workshop !== 'object' || Array.isArray(workshop)) throw new ValidationError(`${labels.workshop} 配置格式不正确`);
    const workshopUrl = workshop.workshopUrl === '' ? '' : urlField(workshop.workshopUrl, `${labels.workshop} URL`);
    if (typeof workshop.workshopCode !== 'string' || workshop.workshopCode.length > 256 || /[\x00-\x1f\x7f]/.test(workshop.workshopCode)) throw new ValidationError(`${labels.eventCode} 请填写单行文本，或留空`);
    if (typeof workshop.id !== 'string' || !workshop.id) throw new ValidationError(`${labels.workshop} 入口标识不正确，请重新加载页面`);
    return { id: workshop.id, workshopUrl, workshopCode: workshop.workshopCode.trim() };
  });
  const current = eventView(db, eventId), seen = new Set();
    const urls = new Set();
    for (const record of records) {
      if (seen.has(record.id)) throw new ValidationError(`${labels.workshop} 入口重复`);
      const owner = db.prepare('SELECT event_id FROM workshops WHERE id = ?').get(record.id);
      if (owner && owner.event_id !== eventId) throw new ValidationError(`${labels.workshop} 入口不属于当前活动`);
      if (!owner && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record.id)) throw new ValidationError(`新 ${labels.workshop} 入口标识不正确`);
      if (!record.workshopUrl && (record.workshopCode || !current.workshops.some(w => w.id === record.id && !w.workshopUrl))) throw new ValidationError(`${labels.workshop} URL 不能为空；请通过 CSV 导入入口`);
      if (record.workshopUrl && urls.has(record.workshopUrl)) throw new ValidationError(`${labels.workshop} URL 重复，请保留不同的入口链接`);
      if (record.workshopUrl) urls.add(record.workshopUrl);
      seen.add(record.id);
    }
    if (current.workshops.some(w => !seen.has(w.id))) throw new ConflictError(`已有 ${labels.workshop} 入口不能移除，请重新加载页面后保留所有入口再保存`);
    let position = Math.max(0, ...current.workshops.map(w => w.position));
    const update = db.prepare('UPDATE workshops SET url = ?, code = ? WHERE id = ? AND event_id = ?');
    const insert = db.prepare('INSERT INTO workshops (id, event_id, position, url, code) VALUES (?, ?, ?, ?, ?)');
    for (const record of records) {
      if (current.workshops.some(w => w.id === record.id)) update.run(record.workshopUrl, record.workshopCode, record.id, eventId);
      else insert.run(record.id, eventId, ++position, record.workshopUrl, record.workshopCode);
    }
  db.prepare('UPDATE events SET game_portal_url = ?, tutorial_url = ? WHERE id = ?').run(gamePortalUrl, tutorialUrl ?? current.tutorialUrl, eventId);
  return eventView(db, eventId);
}
