import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from './errors.js';
import { eventView, urlField } from './event.js';
import { defaultEventConfig, getEventConfig } from '../config/event-config.js';

export const RESOURCE_CSV_HEADER = ['workshop_url', 'team_code'];
function rowError(line, message) { return new ValidationError(`第 ${line} 行：${message}。本次未导入任何资源。`); }
function parseLine(line, number) {
  const cells = []; let value = '', quoted = false, closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else value += c;
    } else if (c === ',') { cells.push(value.trim()); value = ''; closed = false; }
    else if (c === '"' && !value.trim() && !closed) { value = ''; quoted = true; }
    else if (c === '"' || (closed && c.trim())) throw rowError(number, 'CSV 引号格式不正确');
    else value += c;
  }
  if (quoted) throw rowError(number, '引号未闭合，每份资源请使用一行');
  cells.push(value.trim()); return cells;
}
export function parseResourceCsv(csv, labels = defaultEventConfig().labels) {
  if (typeof csv !== 'string' || !csv.trim()) throw new ValidationError('请选择有内容的 CSV 文件');
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).map((text, i) => ({ text, line: i + 1 })).filter(x => x.text.trim());
  const header = parseLine(lines[0].text, lines[0].line);
  if (header.length !== 2 || !RESOURCE_CSV_HEADER.every(name => header.includes(name))) throw rowError(lines[0].line, '表头应为 workshop_url,team_code，请下载新的两列模板');
  const records = lines.slice(1).map(({ text, line }) => {
    const cells = parseLine(text, line);
    if (cells.length !== 2) throw rowError(line, `每行需要 ${labels.workshop} URL 和 ${labels.teamCode} 两列，请使用 CSV 模板`);
    const code = cells[header.indexOf('team_code')];
    if (!code || code.length > 256 || /[\x00-\x1f\x7f]/.test(code)) throw rowError(line, `${labels.teamCode} 必须是 1 至 256 个字符的单行文本`);
    let workshopUrl;
    try { workshopUrl = urlField(cells[header.indexOf('workshop_url')], `${labels.workshop} URL`); }
    catch (error) { throw rowError(line, error.message); }
    return { gamePortalCode: code, workshopUrl, line };
  });
  if (!records.length) throw new ValidationError(`CSV 至少需要一个 ${labels.teamCode}`);
  return records;
}
export function resourceView(row, event, labels = defaultEventConfig().labels) {
  if (!row) return null;
  const workshop = event.workshops.find(w => w.id === row.workshop_id);
  if (!workshop) throw new NotFoundError(`资源对应的 ${labels.workshop} 入口不存在`);
  return { id: row.id, gamePortalCode: row.game_portal_code, teamId: row.team_id, assignedAt: row.assigned_at,
    workshopId: workshop.id, workshopLabel: workshop.label, workshopUrl: workshop.workshopUrl, workshopCode: workshop.workshopCode, gamePortalUrl: event.gamePortalUrl };
}
export function resourceForTeam(db, eventId, teamId) {
  return resourceView(db.prepare('SELECT * FROM resources WHERE event_id = ? AND team_id = ?').get(eventId, teamId), eventView(db, eventId));
}
export function resourceInventory(db, eventId) {
  const row = db.prepare('SELECT count(*) AS total, count(team_id) AS assigned FROM resources WHERE event_id = ?').get(eventId);
  return { ...row, remaining: row.total - row.assigned };
}
export function importResourcesCsv(db, eventId, csv) {
  const labels = getEventConfig(db, eventId).labels;
  const records = parseResourceCsv(csv, labels);
  db.exec('BEGIN IMMEDIATE');
  try {
    eventView(db, eventId);
    const result = { added: 0, skipped: 0 };
    const existing = db.prepare('SELECT r.id, w.url FROM resources r JOIN workshops w ON r.workshop_id = w.id AND r.event_id = w.event_id WHERE r.event_id = ? AND r.game_portal_code = ?');
    const matchingWorkshops = db.prepare('SELECT id FROM workshops WHERE event_id = ? AND url = ?');
    const spare = db.prepare("SELECT w.id FROM workshops w WHERE w.event_id = ? AND w.url = '' AND w.code = '' AND NOT EXISTS (SELECT 1 FROM resources r WHERE r.workshop_id = w.id) ORDER BY w.position LIMIT 1");
    const createWorkshop = db.prepare('INSERT INTO workshops (id,event_id,position,url) VALUES (?,?,?,?)');
    let position = db.prepare('SELECT coalesce(max(position),0) position FROM workshops WHERE event_id = ?').get(eventId).position;
    const insert = db.prepare('INSERT INTO resources (id, event_id, game_portal_code, workshop_id, created_at) VALUES (?, ?, ?, ?, ?)');
    for (const record of records) {
      const previous = existing.get(eventId, record.gamePortalCode);
      if (previous && previous.url !== record.workshopUrl) throw rowError(record.line, `该 ${labels.teamCode} 已绑定其他 ${labels.workshop} 链接，请检查 CSV`);
      if (previous) { result.skipped++; continue; }
      const matches = matchingWorkshops.all(eventId, record.workshopUrl);
      if (matches.length > 1) throw rowError(record.line, `该 ${labels.workshop} URL 对应多个入口，请先在活动配置中更正重复链接`);
      let workshopId = matches[0]?.id;
      if (!workshopId) {
        workshopId = spare.get(eventId)?.id;
        if (workshopId) db.prepare('UPDATE workshops SET url = ? WHERE id = ?').run(record.workshopUrl, workshopId);
        else { workshopId = randomUUID(); createWorkshop.run(workshopId, eventId, ++position, record.workshopUrl); }
      }
      insert.run(randomUUID(), eventId, record.gamePortalCode, workshopId, new Date().toISOString()); result.added++;
    }
    db.exec('COMMIT'); return result;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function claimResourceWithinTransaction(db, eventId, teamId) {
  if (!db.prepare('SELECT id FROM teams WHERE id = ? AND event_id = ?').get(teamId, eventId)) throw new NotFoundError('未找到个人队伍');
  let resource = resourceForTeam(db, eventId, teamId);
  if (!resource && eventView(db, eventId).resourcesReady) {
    const available = db.prepare(`SELECT r.id FROM resources r JOIN workshops w ON w.id = r.workshop_id AND w.event_id = r.event_id
      WHERE r.event_id = ? AND r.team_id IS NULL AND w.url <> '' ORDER BY r.created_at, r.rowid LIMIT 1`).get(eventId);
    if (available) {
      const updated = db.prepare('UPDATE resources SET team_id = ?, assigned_at = ? WHERE id = ? AND team_id IS NULL')
        .run(teamId, new Date().toISOString(), available.id);
      if (updated.changes !== 1) throw new ConflictError('资源正在分配，请重试');
      resource = resourceForTeam(db, eventId, teamId);
    }
  }
  return resource;
}
export function claimResource(db, eventId, teamId) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const resource = claimResourceWithinTransaction(db, eventId, teamId);
    db.exec('COMMIT'); return resource;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
