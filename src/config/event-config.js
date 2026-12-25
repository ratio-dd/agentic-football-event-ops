import { ConflictError, DomainError, NotFoundError, ValidationError } from '../domain/errors.js';
import { hasValidCompetitionPlan, validateCompetitionRules } from '../domain/competition-plan.js';
import { withTransaction } from '../db/transaction.js';

export const LABEL_KEYS = [
  'workshop', 'portal', 'teamCode', 'eventCode', 'tutorial', 'resource', 'team', 'staff',
  'participantResources', 'participantLogin', 'myTeam', 'mySchedule', 'teamManagement',
  'staffArea', 'competition', 'eventSettings', 'display', 'displayOverview', 'displayBracket', 'displayBracketTitle',
];
export const COPY_KEYS = [
  'participantIntro', 'loginIntro', 'emailLoginIntro', 'teamNote', 'footerNote',
  'completionCriterion', 'workshopHint', 'workshopAfterOpen', 'portalHint', 'portalAfterOpen',
  'tutorialHint', 'workshopDescription', 'workshopRegistrationHint', 'workshopEmptyHint',
  'importCodes', 'importHint', 'importHintSecond', 'importButton', 'eventSettingsHint',
  'tutorialUrlHint', 'portalUrlHint', 'teamManagementHint', 'displayTagline', 'displayEmpty',
  'displayLoading', 'displayRetry', 'displayNext', 'displayRoundResults', 'displayWaitingSchedule',
  'displayRoundFinished', 'displayAllFinished', 'displayGroupFinished', 'displayTbd',
  'displayChampion', 'displayThirdPlace', 'enterWorkshop', 'openPortal', 'viewTutorial',
  'workshopLinkLabel', 'workshopEntryLabel', 'workshopUrlLabel', 'portalUrlLabel', 'eventCodeOptionalLabel', 'tutorialUrlLabel',
  'displayGroupStandings', 'displayFinal', 'displayKnockout', 'displayGroupRoundTitle', 'displayStartingSoon',
  'demoIntro', 'demoFlow', 'demoFooter',
];
export const THEME_KEYS = [
  'primary', 'primaryStrong', 'primaryDeep', 'accent', 'accentSoft', 'onPrimary', 'onAccent',
  'surface', 'surfaceAlt', 'card', 'text', 'muted', 'border', 'danger',
];
export const FEATURE_KEYS = ['teamGrouping', 'competition', 'display', 'tutorial'];

export function defaultEventConfig(eventName = 'Agentic Football') {
  return {
    brand: { name: eventName, label: 'Workshop' },
    labels: {
      workshop: 'Workshop',
      portal: 'Player Portal',
      teamCode: 'Team Code',
      eventCode: 'Event Code',
      tutorial: '补充教程',
      resource: '资源',
      team: '队伍',
      staff: '工作人员',
      participantResources: '我的活动资源',
      participantLogin: '领取你的活动资源',
      myTeam: '我的队伍',
      mySchedule: '我的赛程',
      teamManagement: '组队管理',
      staffArea: '工作人员后台',
      competition: '赛程与积分',
      eventSettings: '活动配置',
      display: '现场大屏',
      displayOverview: '现场进程',
      displayBracket: '淘汰赛对阵图',
      displayBracketTitle: '淘汰赛晋级图',
    },
    copy: {
      participantIntro: '先完成 {workshop}，再进入 {portal}。',
      loginIntro: '用邮箱登录，获取 {workshop} 和 {portal} 入口。',
      emailLoginIntro: '填写自己的邮箱，直接领取资源。再次进入时请使用同一个邮箱。',
      teamNote: '同队成员共用下方 {teamCode} 和 {workshop} 入口。',
      footerNote: '跑完一场人机对战后，请找{staff}确认。',
      completionCriterion: '完成标准：已配置 5 个 agents，并跑完一场人机对战。',
      workshopHint: '创建并部署你的 5 个 agents。',
      workshopAfterOpen: '进入后，按 {workshop} 页面提示登录。',
      portalHint: '配置球员，完成一场人机对战。',
      portalAfterOpen: '进入后手动粘贴 {teamCode}。',
      tutorialHint: '{workshop} 遇到困难？跟着教程继续操作。',
      workshopDescription: '点击或复制 {workshop} 链接到浏览器打开，输入邮箱获得一次性验证码进行 {workshop} 注册。',
      workshopRegistrationHint: '进入后，按 {workshop} 页面提示登录。',
      workshopEmptyHint: '链接待{staff}配置',
      importCodes: '导入 {teamCode}',
      importHint: 'CSV 两列：workshop_url、team_code。每行是一组对应关系，同一 {workshop} 链接可以重复填写。',
      importHintSecond: '不需要提前添加或选择 {workshop}。相同绑定重复导入会跳过；同一 Code 对应不同链接会报错，原绑定保持不变。',
      importButton: '导入 {teamCode}',
      eventSettingsHint: '{workshop} 链接由 CSV 自动汇总。如链接未包含 {eventCode}，可在这里按链接补填。修改链接会影响已绑定的资源。',
      tutorialUrlHint: '可填写飞书等独立教程链接。在 {workshop} 和 {portal} 之间显示，新标签页打开；留空则隐藏，可稍后填写。',
      portalUrlHint: '全体参与者共用。',
      teamManagementHint: '勾选成员后合并到其他队伍、拆分为新队，或将整队拆为单人队。合并时目标队伍保留自己的资源，被清空队伍的 {teamCode} 会释放回库存；新队会从库存自动领取一份资源。',
      displayTagline: '现场大屏 · 自动更新',
      displayEmpty: '比赛名单与赛程将在现场确认后公布',
      displayLoading: '正在连接现场数据',
      displayRetry: '请稍后重试',
      displayNext: '下一场',
      displayRoundResults: '本轮赛果',
      displayWaitingSchedule: '等待工作人员生成赛程',
      displayRoundFinished: '本轮比赛全部结束，等待下一轮',
      displayAllFinished: '全部比赛已结束',
      displayGroupFinished: '小组赛全部结束，等待生成淘汰赛',
      displayTbd: '待定',
      displayChampion: '冠军',
      displayThirdPlace: '三四名决赛',
      enterWorkshop: '进入 {workshop}',
      openPortal: '打开 {portal}',
      viewTutorial: '查看{tutorial}',
      workshopLinkLabel: '{workshop} 链接',
      workshopEntryLabel: '{workshop} 入口',
      workshopUrlLabel: '{workshop} URL',
      portalUrlLabel: '{portal} URL',
      eventCodeOptionalLabel: '{eventCode}（可选）',
      tutorialUrlLabel: '{tutorial} URL（可选）',
      displayGroupStandings: '{group} 组积分榜',
      displayFinal: '冠亚军决赛',
      displayKnockout: '淘汰赛',
      displayGroupRoundTitle: '小组赛 · 第 {round} / {total} 轮',
      displayStartingSoon: '比赛即将开始',
      demoIntro: '这里用于验证外链能在新标签页打开。当前页面不是真实外部平台，不会创建云资源或运行比赛。',
      demoFlow: '先在 {workshop} 创建并部署 5 个 agents，再进入 {portal}，输入 {teamCode} 配置球队并跑一场人机对战。完成后请{staff}确认。',
      demoFooter: '关闭此标签页即可回到你的资源页。正式活动时，工作人员导入真实入口，教程链接指向外部文档。',
    },
    theme: {
      primary: '#0f3d2e',
      primaryStrong: '#1e7a4f',
      primaryDeep: '#08291f',
      accent: '#c6f36b',
      accentSoft: '#e8ff9c',
      onPrimary: '#f5faf1',
      onAccent: '#102a1e',
      surface: '#faf6e8',
      surfaceAlt: '#f9faf6',
      card: '#fffef9',
      text: '#23352b',
      muted: '#5c6b60',
      border: '#d7dfd1',
      danger: '#a13224',
    },
    features: { teamGrouping: true, competition: true, display: true, tutorial: true },
    competition: {
      minTeams: 4,
      maxTeams: 32,
      maxTeamsPerGroup: 4,
      qualifiersPerGroup: 2,
      points: { win: 3, draw: 1, loss: 0 },
      allowGroupDraw: true,
      thirdPlace: true,
    },
  };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function textField(value, name, max, { allowEmpty = false, multiline = false } = {}) {
  if (typeof value !== 'string') throw new ValidationError(`${name} 必须是文本`);
  const normalized = multiline ? value.replaceAll('\r\n', '\n').trim() : value.trim();
  if (!allowEmpty && !normalized) throw new ValidationError(`${name} 不能为空`);
  if (normalized.length > max) throw new ValidationError(`${name} 不能超过 ${max} 个字符`);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(normalized)) throw new ValidationError(`${name} 包含不支持的控制字符`);
  if (!multiline && /[\r\n]/.test(normalized)) throw new ValidationError(`${name} 必须是单行文本`);
  return normalized;
}
function colorField(value, name) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value.trim())) throw new ValidationError(`${name} 必须是十六进制颜色，例如 #0f3d2e`);
  let color = value.trim().toLowerCase();
  if (color.length === 4) color = `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`;
  return color;
}
function booleanField(value, name) {
  if (typeof value !== 'boolean') throw new ValidationError(`${name} 必须是 true 或 false`);
  return value;
}
function intField(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new ValidationError(`${name} 必须是 ${min}–${max} 的整数`);
  return value;
}
function rejectUnknown(object, allowed, name) {
  const unknown = Object.keys(object).find(key => !allowed.includes(key));
  if (unknown) throw new ValidationError(`${name} 包含未知配置：${unknown}`);
}

function mergeConfig(base, input) {
  if (!isObject(input)) throw new ValidationError('活动配置格式不正确');
  const merged = clone(base);
  for (const key of Object.keys(input)) {
    if (!['brand', 'labels', 'copy', 'theme', 'features', 'competition'].includes(key)) throw new ValidationError(`未知配置段：${key}`);
  }
  for (const section of ['brand', 'labels', 'copy', 'theme', 'features']) {
    if (input[section] === undefined) continue;
    if (!isObject(input[section])) throw new ValidationError(`${section} 配置格式不正确`);
    merged[section] = { ...merged[section], ...input[section] };
  }
  if (input.competition !== undefined) {
    if (!isObject(input.competition)) throw new ValidationError('competition 配置格式不正确');
    const currentPoints = merged.competition.points;
    merged.competition = { ...merged.competition, ...input.competition, points: currentPoints };
    if (input.competition.points !== undefined) {
      if (!isObject(input.competition.points)) throw new ValidationError('积分配置格式不正确');
      merged.competition.points = { ...currentPoints, ...input.competition.points };
    }
  }
  return merged;
}

export function validateEventConfig(input, base = defaultEventConfig()) {
  const merged = mergeConfig(base, input);
  rejectUnknown(merged.brand, ['name', 'label'], 'brand');
  rejectUnknown(merged.labels, LABEL_KEYS, 'labels');
  rejectUnknown(merged.copy, COPY_KEYS, 'copy');
  rejectUnknown(merged.theme, THEME_KEYS, 'theme');
  rejectUnknown(merged.features, FEATURE_KEYS, 'features');
  rejectUnknown(merged.competition, ['minTeams', 'maxTeams', 'maxTeamsPerGroup', 'qualifiersPerGroup', 'points', 'allowGroupDraw', 'thirdPlace'], 'competition');
  rejectUnknown(merged.competition.points, ['win', 'draw', 'loss'], 'competition.points');
  const config = clone(merged);
  config.brand.name = textField(config.brand.name, '活动名称', 80);
  config.brand.label = textField(config.brand.label, '品牌副标题', 60);
  for (const key of LABEL_KEYS) config.labels[key] = textField(config.labels[key], `labels.${key}`, 80);
  for (const key of COPY_KEYS) config.copy[key] = textField(config.copy[key], `copy.${key}`, 600, { allowEmpty: true, multiline: true });
  for (const key of THEME_KEYS) config.theme[key] = colorField(config.theme[key], `theme.${key}`);
  for (const key of FEATURE_KEYS) config.features[key] = booleanField(config.features[key], `features.${key}`);
  config.competition.minTeams = intField(config.competition.minTeams, 'competition.minTeams', 2, 64);
  config.competition.maxTeams = intField(config.competition.maxTeams, 'competition.maxTeams', 2, 256);
  if (config.competition.maxTeams < config.competition.minTeams) throw new ValidationError('competition.maxTeams 不能小于 minTeams');
  config.competition.maxTeamsPerGroup = intField(config.competition.maxTeamsPerGroup, 'competition.maxTeamsPerGroup', 2, 8);
  config.competition.qualifiersPerGroup = intField(config.competition.qualifiersPerGroup, 'competition.qualifiersPerGroup', 1, config.competition.maxTeamsPerGroup);
  config.competition.points.win = intField(config.competition.points.win, 'competition.points.win', 0, 10);
  config.competition.points.draw = intField(config.competition.points.draw, 'competition.points.draw', 0, 10);
  config.competition.points.loss = intField(config.competition.points.loss, 'competition.points.loss', 0, 10);
  config.competition.allowGroupDraw = booleanField(config.competition.allowGroupDraw, 'competition.allowGroupDraw');
  config.competition.thirdPlace = booleanField(config.competition.thirdPlace, 'competition.thirdPlace');
  validateCompetitionRules(config.competition);
  if (!hasValidCompetitionPlan(config.competition)) throw new ValidationError('competition 配置无法生成有效赛程：请在队伍数范围内至少有一组规则能分成每组至少 2 队，且晋级总数是 2 的幂');
  return config;
}

function reportCorruptConfig(eventId, reason) {
  console.error('EVENT_CONFIG_CORRUPT', JSON.stringify({ eventId, reason }));
  throw new DomainError('活动配置已损坏，请工作人员在后台重置或重新保存配置', 500, 'EVENT_CONFIG_CORRUPT');
}

const configCache = new WeakMap();
function freezeConfig(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeConfig(child);
  return Object.freeze(value);
}
export function getEventConfig(db, eventId) {
  const row = db.prepare('SELECT name, config_json AS configJson FROM events WHERE id = ?').get(eventId);
  if (!row) throw new NotFoundError('活动不存在');
  const fingerprint = `${row.name || ''}\u0000${row.configJson || ''}`;
  const byEvent = configCache.get(db);
  const cached = byEvent?.get(eventId);
  if (cached?.fingerprint === fingerprint) return cached.config;
  const base = defaultEventConfig(row.name || 'Agentic Football');
  let stored = {};
  if (row.configJson) {
    try {
      stored = JSON.parse(row.configJson);
      if (!isObject(stored)) throw new Error('config_json must be an object');
    } catch (error) { reportCorruptConfig(eventId, error.message); }
  }
  let config;
  try { config = freezeConfig(validateEventConfig(stored, base)); }
  catch (error) { reportCorruptConfig(eventId, error.message); }
  if (!byEvent) configCache.set(db, new Map([[eventId, { fingerprint, config }]]));
  else byEvent.set(eventId, { fingerprint, config });
  return config;
}

export function resetEventConfig(db, eventId) {
  const row = db.prepare('SELECT name FROM events WHERE id = ?').get(eventId);
  if (!row) throw new NotFoundError('活动不存在');
  const config = validateEventConfig({}, defaultEventConfig(row.name || 'Agentic Football'));
  withTransaction(db, () => {
    db.prepare('UPDATE events SET name = ?, config_json = ? WHERE id = ?').run(config.brand.name, JSON.stringify(config), eventId);
  });
  return config;
}

export function updateEventConfig(db, eventId, input) {
  return withTransaction(db, () => updateEventConfigWithinTransaction(db, eventId, input));
}
export function updateEventConfigWithinTransaction(db, eventId, input) {
  const current = getEventConfig(db, eventId);
  const next = validateEventConfig(input, current);
  if (JSON.stringify(next.competition) !== JSON.stringify(current.competition) && db.prepare('SELECT 1 FROM tournaments WHERE event_id = ?').get(eventId)) {
    throw new ConflictError('已有赛程，不能修改比赛规则；请先作废赛程', 409);
  }
  if (!next.features.competition && (db.prepare('SELECT 1 FROM tournaments WHERE event_id = ?').get(eventId) || db.prepare('SELECT 1 FROM competitions WHERE event_id = ?').get(eventId))) {
    throw new ConflictError('已有赛程或冻结名单，不能关闭赛程与积分', 409);
  }
  db.prepare('UPDATE events SET name = ?, config_json = ? WHERE id = ?').run(next.brand.name, JSON.stringify(next), eventId);
  return next;
}

export function themeCss(config) {
  const theme = config.theme;
  return `:root{--event-primary:${theme.primary};--event-primary-strong:${theme.primaryStrong};--event-primary-deep:${theme.primaryDeep};--event-accent:${theme.accent};--event-accent-soft:${theme.accentSoft};--event-on-primary:${theme.onPrimary};--event-on-accent:${theme.onAccent};--event-surface:${theme.surface};--event-surface-alt:${theme.surfaceAlt};--event-card:${theme.card};--event-text:${theme.text};--event-muted:${theme.muted};--event-border:${theme.border};--event-danger:${theme.danger};}`;
}

export function publicConfig(config) {
  return clone(config);
}
