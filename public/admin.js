import { $, api, message, escapeHtml as esc, resourceCards, installCopy, loadConfig, runtimeEventConfig, copyText, setRuntimeConfig } from './shared.js';
installCopy();
let participants = [], teams = [], teamAudit = [], competition = null, loaded = false, loading = false, listError = false, epoch = 0;
let settingsDirty = false, settingsRevision = 0, refreshRun = 0;
const editedSettings = new Set();
const expanded = new Set(), pending = new Map(), notices = new Map(), revisions = new Map();
function readWorkshopSettings() {
  return [...$('#workshop-settings').querySelectorAll('[data-workshop]')].map(field => ({ id: field.dataset.workshop, workshopUrl: field.querySelector('[data-workshop-url]').value, workshopCode: field.querySelector('[data-workshop-code]').value }));
}
function renderWorkshopSettings(workshops) {
  $('#workshop-settings').innerHTML = workshops.map((w, index) => {
    const urlId = index === 0 ? 'workshop-url' : `workshop-url-${w.id}`, codeId = index === 0 ? 'workshop-code' : `workshop-code-${w.id}`;
    return `<fieldset class="workshop-setting" data-workshop="${esc(w.id)}" data-position="${w.position}" ><legend>${esc(copyText('workshopEntryLabel'))}</legend><div class="settings-fields"><div><label for="${esc(urlId)}">${esc(copyText('workshopUrlLabel'))}</label><input id="${esc(urlId)}" data-workshop-url type="url" ${w.workshopUrl ? 'required' : ''} maxlength="2048" autocomplete="off" value="${esc(w.workshopUrl)}"></div><div><label for="${esc(codeId)}">${esc(copyText('eventCodeOptionalLabel'))}</label><input id="${esc(codeId)}" data-workshop-code type="text" maxlength="256" autocomplete="off" value="${esc(w.workshopCode)}"><p class="hint">URL 已带 Code 时留空，参与者页面就不显示复制。</p></div></div></fieldset>`;
  }).join('');
}
const THEME_FIELDS = {
  primary: '主色', primaryStrong: '主色强调', primaryDeep: '主色深色', accent: '强调色', accentSoft: '强调色浅色',
  onPrimary: '主色上文字', onAccent: '强调色上文字', surface: '页面背景', surfaceAlt: '次背景', card: '卡片背景',
  text: '正文文字', muted: '次要文字', border: '边框', danger: '危险操作',
};
function renderConfigSettings(config) {
  $('#brand-name').value = config.brand.name;
  $('#brand-label').value = config.brand.label;
  document.querySelectorAll('[data-feature]').forEach(input => { input.checked = Boolean(config.features[input.dataset.feature]); });
  const rules = config.competition;
  $('#rule-min-teams').value = rules.minTeams;
  $('#rule-max-teams').value = rules.maxTeams;
  $('#rule-max-teams-per-group').value = rules.maxTeamsPerGroup;
  $('#rule-qualifiers-per-group').value = rules.qualifiersPerGroup;
  $('#rule-win').value = rules.points.win;
  $('#rule-draw').value = rules.points.draw;
  $('#rule-loss').value = rules.points.loss;
  $('#rule-allow-group-draw').checked = rules.allowGroupDraw;
  $('#rule-third-place').checked = rules.thirdPlace;
  $('#theme-settings').innerHTML = Object.entries(THEME_FIELDS)
    .map(([key, label]) => `<label class="theme-field"><span>${esc(label)}</span><input type="color" data-theme="${key}" value="${esc(config.theme[key])}" aria-label="${esc(label)}"></label>`).join('');
  $('#labels-json').value = JSON.stringify(config.labels, null, 2);
  $('#copy-json').value = JSON.stringify(config.copy, null, 2);
}
function readJsonObject(selector, label) {
  let value;
  try { value = JSON.parse($(selector).value); } catch { throw new Error(`${label} 不是有效的 JSON`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} 必须是 JSON 对象`);
  return value;
}
function readConfigSettings() {
  return {
    brand: { name: $('#brand-name').value, label: $('#brand-label').value },
    labels: readJsonObject('#labels-json', '术语 labels'),
    copy: readJsonObject('#copy-json', '文案 copy'),
    features: Object.fromEntries([...document.querySelectorAll('[data-feature]')].map(input => [input.dataset.feature, input.checked])),
    theme: Object.fromEntries([...document.querySelectorAll('[data-theme]')].map(input => [input.dataset.theme, input.value])),
    competition: {
      minTeams: Number($('#rule-min-teams').value), maxTeams: Number($('#rule-max-teams').value),
      maxTeamsPerGroup: Number($('#rule-max-teams-per-group').value), qualifiersPerGroup: Number($('#rule-qualifiers-per-group').value),
      points: { win: Number($('#rule-win').value), draw: Number($('#rule-draw').value), loss: Number($('#rule-loss').value) },
      allowGroupDraw: $('#rule-allow-group-draw').checked, thirdPlace: $('#rule-third-place').checked,
    },
  };
}
function showLogin(text = '') {
  epoch++;
  $('#admin-auth').hidden = false; $('#admin-workbench').hidden = true;
  participants = []; teams = []; teamAudit = []; competition = null; loaded = false; listError = false; expanded.clear(); pending.clear(); notices.clear();
  $('#participants').replaceChildren(); $('#resource-file').value = ''; message($('#import-message'));
  $('#team-list').replaceChildren(); $('#team-audit').replaceChildren(); message($('#team-message'));
  $('#competition-body').replaceChildren(); message($('#competition-message'));
  const labels = runtimeEventConfig()?.labels;
  $('#team-panel').hidden = true; $('#toggle-teams').setAttribute('aria-expanded', 'false'); if (labels) $('#toggle-teams').textContent = labels.teamManagement;
  $('#competition-panel').hidden = true; $('#toggle-competition').setAttribute('aria-expanded', 'false'); if (labels) $('#toggle-competition').textContent = labels.competition;
  $('#settings-form').reset(); settingsDirty = false; settingsRevision++; refreshRun++;
  editedSettings.clear();
  $('#workshop-settings').replaceChildren();
  $('#inventory').textContent = ''; $('#settings-summary').textContent = ''; message($('#settings-message'));
  message($('#login-message'), text, Boolean(text));
}
function showWorkbench() { $('#admin-auth').hidden = true; $('#admin-workbench').hidden = false; }
function applyFeatureVisibility() {
  const features = runtimeEventConfig().features;
  $('#toggle-teams').hidden = !(features.teamGrouping || features.competition);
  $('#toggle-competition').hidden = !features.competition;
  if (!features.competition) { $('#competition-panel').hidden = true; $('#toggle-competition').setAttribute('aria-expanded', 'false'); }
  if (!(features.teamGrouping || features.competition)) { $('#team-panel').hidden = true; $('#toggle-teams').setAttribute('aria-expanded', 'false'); }
}
function completionContent(person) {
  const saving = pending.has(person.id), checked = saving ? pending.get(person.id) : Boolean(person.completedAt);
  const notice = notices.get(person.id);
  return `<label class="completion-label"><input type="checkbox" data-complete="${esc(person.id)}" aria-label="确认 ${esc(person.email)} 完成" ${checked ? 'checked' : ''} ${saving || !person.resource ? 'disabled' : ''}><span>${saving ? '保存中…' : checked ? '已完成' : '未完成'}</span></label><p class="row-message ${notice?.error ? 'error' : ''}" role="status">${esc(!person.resource ? '领取资源后可确认' : notice?.text || '')}</p>`;
}
function render() {
  const focused = document.activeElement;
  const focusId = focused?.dataset.complete || focused?.dataset.details;
  const focusType = focused?.dataset.complete ? 'complete' : 'details';
  const query = $('#email-search').value.trim().toLowerCase();
  const visible = participants.filter(person => person.email.includes(query));
  $('#participants').innerHTML = visible.map(person => `<tr class="participant-row" data-id="${esc(person.id)}"><td class="email">${esc(person.email)}<small class="team-code">${esc(teams.find(team => team.id === person.teamId)?.code || '')}</small></td><td class="resource-cell">${person.resource ? `<code>${esc(person.resource.gamePortalCode)}</code><a class="resource-workshop" href="${esc(person.resource.workshopUrl)}" target="_blank" rel="noopener noreferrer">${esc(copyText('workshopLinkLabel'))} ↗</a><button type="button" class="text-button" data-details="${esc(person.id)}" aria-expanded="${expanded.has(person.id)}" aria-controls="detail-${esc(person.id)}">${expanded.has(person.id) ? '收起' : '查看'}</button>` : '<span class="hint">暂未分配</span>'}</td><td class="completion-cell">${completionContent(person)}</td></tr>${person.resource && expanded.has(person.id) ? `<tr id="detail-${esc(person.id)}"><td colspan="3" class="resource-detail"><div class="detail-cards">${resourceCards(person.resource)}</div></td></tr>` : ''}`).join('');
  $('#participants-table').hidden = !visible.length;
  if (loaded && !listError) message($('#list-message'), visible.length ? '' : participants.length ? '没有找到匹配的邮箱' : '还没有参与者登录');
  $('#clear-search').hidden = !loaded || !query || Boolean(visible.length);
  $('#count').textContent = loaded ? query ? `匹配 ${visible.length} 位参与者` : `共 ${participants.length} 位参与者` : '';
  if (focusId) document.querySelector(`[data-${focusType}="${CSS.escape(focusId)}"]`)?.focus();
}
function updateCompletionCell(id) {
  const person = participants.find(p => p.id === id), row = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!person || !row) return;
  const cell = row.querySelector('.completion-cell'), checkbox = cell.querySelector('input');
  const saving = pending.has(id), checked = saving ? pending.get(id) : Boolean(person.completedAt);
  checkbox.checked = checked; checkbox.disabled = saving || !person.resource;
  cell.querySelector('label span').textContent = saving ? '保存中…' : checked ? '已完成' : '未完成';
  const notice = notices.get(id);
  message(cell.querySelector('.row-message'), !person.resource ? '领取资源后可确认' : notice?.text || '', Boolean(notice?.error));
}
function renderTeams() {
  const teamList = $('#team-list'), auditList = $('#team-audit');
  const config = runtimeEventConfig(); const labels = config.labels, features = config.features;
  const tournament = competition?.tournament, frozenIds = competition?.frozenTeamIds || [];
  teamList.innerHTML = teams.map(team => {
    const options = teams.filter(other => other.id !== team.id)
      .map(other => `<option value="${esc(other.id)}">${esc(other.code)}（${other.members.length} 人）</option>`).join('');
    const locked = Boolean(tournament || frozenIds.includes(team.id));
    const groupingDisabled = locked || !features.teamGrouping;
    const members = team.members.map(member => `<li><label class="team-member"><input type="checkbox" data-team-member value="${esc(member.id)}"><span>${esc(member.email)}</span></label></li>`).join('');
    const qualificationLabel = team.qualifiedAt ? '✓ 已确认参赛' : team.resource ? '未确认参赛' : '暂无资源，不能确认参赛';
    const qualificationButton = `<button type="button" class="button quiet" data-team-qualification="${team.qualifiedAt ? 'false' : 'true'}" ${!features.competition || locked || (!team.qualifiedAt && !team.resource) ? 'disabled' : ''}>${team.qualifiedAt ? '取消参赛确认' : '确认参赛'}</button>`;
    const qualificationLine = features.competition ? `<div class="qualification-line"><span>${qualificationLabel}</span>${qualificationButton}</div>` : '';
    return `<article class="team-manage-card" data-team-card="${esc(team.id)}"><header><h3>${esc(labels.team)} ${esc(team.code)}<small>${team.members.length} 人</small></h3><span>${team.resource ? `${esc(labels.teamCode)} <code>${esc(team.resource.gamePortalCode)}</code>` : '暂无资源'}</span></header>${qualificationLine}<ul>${members}</ul><div class="team-actions"><select data-team-target aria-label="选择 ${esc(team.code)} 并入的目标队伍" ${!options || groupingDisabled ? 'disabled' : ''}>${options || '<option value="">没有其他队伍</option>'}</select><button type="button" class="button quiet" data-team-action="move" ${!options || groupingDisabled ? 'disabled' : ''}>移入所选队伍</button><button type="button" class="button quiet" data-team-action="split" ${groupingDisabled ? 'disabled' : ''}>所选拆为新队</button><button type="button" class="button quiet" data-team-action="dissolve" ${team.members.length > 1 && !groupingDisabled ? '' : 'disabled'}>拆为单人队</button></div></article>`;
  }).join('') || '<p class="hint">还没有队伍。</p>';
  auditList.innerHTML = teamAudit.length ? teamAudit.slice(0, 12).map(entry => `<li><time>${esc(new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false }))}</time><span>${esc(entry.detail)}</span></li>`).join('') : '<li class="hint">暂无操作记录</li>';
}
function standingsTable(rows) {
  return `<table class="standings"><thead><tr><th>队伍</th><th>赛</th><th>胜</th><th>平</th><th>负</th><th>净胜</th><th>分</th></tr></thead><tbody>${rows.map(row => `<tr><td>${esc(row.label)}</td><td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td><td>${row.goalDifference > 0 ? '+' : ''}${row.goalDifference}</td><td>${row.points}</td></tr>`).join('')}</tbody></table>`;
}
function competitionMatchLabel(match) {
  if (match.stage === 'group') return `${match.groupId} 组 · 第 ${match.round} 轮`;
  if (match.placement === 'final') return copyText('displayFinal');
  if (match.placement === 'third_place') return copyText('displayThirdPlace');
  return `淘汰赛第 ${match.round} 轮`;
}
function competitionMatchForm(match) {
  return `<form class="competition-match" data-match-id="${esc(match.id)}"><div class="match-copy"><small>${esc(competitionMatchLabel(match))}</small><strong>${esc(match.teamALabel)} vs ${esc(match.teamBLabel)}</strong></div><input type="number" name="scoreA" min="0" max="999" step="1" required aria-label="${esc(match.teamALabel)} 得分" value="${match.status === 'completed' ? match.scoreA : ''}"><span class="score-sep">:</span><input type="number" name="scoreB" min="0" max="999" step="1" required aria-label="${esc(match.teamBLabel)} 得分" value="${match.status === 'completed' ? match.scoreB : ''}"><button type="submit" class="button quiet">保存赛果</button></form>`;
}
function renderCompetition() {
  const body = $('#competition-body'); if (!body) return;
  const config = runtimeEventConfig(); const rules = config.competition;
  if (!config.features.competition) { body.innerHTML = ''; return; }
  const c = competition || { frozenTeamIds: [], qualifiedTeamIds: [], tournament: null };
  const t = c.tournament, frozen = c.frozenTeamIds || [], qualified = c.qualifiedTeamIds || [];
  let status = `已确认参赛 ${qualified.length} 队 · 尚未冻结名单`;
  if (t) status = t.status === 'group' ? `小组赛进行中 · 第 ${t.currentGroupRound}/${t.totalGroupRounds} 轮` : `淘汰赛进行中 · 第 ${t.currentKnockoutRound}/${t.totalKnockoutRounds} 轮`;
  else if (c.frozenAt) status = `参赛名单已冻结 · ${frozen.length} 队`;
  const button = (action, label, disabled = false) => `<button type="button" class="button quiet" data-competition-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const actions = [];
  let matches = [];
  if (!t) {
    if (!c.frozenAt) actions.push(button('freeze', `冻结参赛名单（${qualified.length} 队）`, qualified.length < rules.minTeams || qualified.length > rules.maxTeams));
    else { actions.push(button('generate', '生成小组赛')); actions.push(button('unfreeze', '解除名单冻结')); }
  } else {
    actions.push(button('void', '作废赛程'));
    if (t.status === 'group') {
      matches = (t.matches || []).filter(match => match.stage === 'group' && match.round === t.currentGroupRound);
      const done = matches.length > 0 && matches.every(match => match.status === 'completed');
      if (done && t.currentGroupRound < t.totalGroupRounds) actions.push(button('advance-group', `完成第 ${t.currentGroupRound} 轮，进入下一轮`));
      if (done && t.currentGroupRound >= t.totalGroupRounds) actions.push(button('knockout', '小组赛完成，生成淘汰赛'));
    } else {
      matches = (t.knockoutMatches || []).filter(match => match.round === t.currentKnockoutRound);
      const done = matches.length > 0 && matches.every(match => match.status === 'completed');
      if (done && t.currentKnockoutRound < t.totalKnockoutRounds) actions.push(button('advance-knockout', `完成第 ${t.currentKnockoutRound} 轮，进入下一轮`));
      if (done && t.currentKnockoutRound >= t.totalKnockoutRounds) status += ' · 全部完成';
    }
  }
  const groups = t?.groups?.length ? `<div class="competition-groups">${t.groups.map(group => `<section class="competition-group"><h4>${esc(group.id)} 组</h4>${standingsTable(group.standings)}</section>`).join('')}</div>` : '';
  const matchList = t ? `<h3>${t.status === 'group' ? `第 ${t.currentGroupRound} 轮对阵` : `第 ${t.currentKnockoutRound} 轮对阵`}</h3>${matches.length ? `<div class="competition-matches">${matches.map(competitionMatchForm).join('')}</div>` : '<p class="competition-empty">本轮暂无对阵。</p>'}` : '';
  body.innerHTML = `<p class="competition-status">${esc(status)}</p><div class="competition-actions">${actions.join('')}</div>${groups}${matchList}`;
}
async function refresh() {
  const run = ++refreshRun, settingsVersion = settingsRevision; loading = true; $('#refresh').disabled = true; $('#list-retry').hidden = true;
  const started = epoch, snapshotRevisions = new Map(revisions);
  message($('#list-message'), '正在加载名单…');
  try {
    const state = await api('/api/admin/state');
    if (started !== epoch || run !== refreshRun || settingsVersion !== settingsRevision) return;
    const settings = state.settings;
    if (settings?.config) setRuntimeConfig(settings.config);
    const labels = runtimeEventConfig().labels;
    const resources = settings.resources;
    const { total, assigned, remaining } = state.inventory;
    $('#inventory').textContent = `资源共 ${total} 份 · 已领取 ${assigned} 份 · 剩余 ${remaining} 份`;
    $('#settings-summary').textContent = resources.resourcesReady ? '' : !resources.gamePortalUrl ? `请在活动配置中填写 ${labels.portal} URL，配置完成前不会发放资源。` : `请导入包含 ${labels.workshop} URL 和 ${labels.teamCode} 的 CSV。`;
    applyFeatureVisibility();
    if (!settingsDirty) {
      renderWorkshopSettings(resources.workshops); $('#portal-url').value = resources.gamePortalUrl; $('#tutorial-url').value = resources.tutorialUrl;
      renderConfigSettings(settings.config);
    }
    else {
      const edits = new Map(readWorkshopSettings().map(w => [w.id, w]));
      renderWorkshopSettings(resources.workshops.map(w => ({ ...w,
        workshopUrl: editedSettings.has(w.id + ':url') ? edits.get(w.id).workshopUrl : w.workshopUrl,
        workshopCode: editedSettings.has(w.id + ':code') ? edits.get(w.id).workshopCode : w.workshopCode })));
    }
    // Do not replace a row's in-flight value with a snapshot taken before its save.
    participants = state.participants.map(person => pending.has(person.id) || revisions.get(person.id) !== snapshotRevisions.get(person.id) ? participants.find(p => p.id === person.id) || person : person);
    teams = state.teams || []; teamAudit = state.teamAudit || []; competition = state.competition || null;
    loaded = true; listError = false; showWorkbench(); render(); renderTeams(); renderCompetition();
  } catch (error) {
    if (started !== epoch || run !== refreshRun) return;
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else { listError = true; message($('#list-message'), '暂时无法读取名单，请重试', true); $('#list-retry').hidden = false; }
  } finally { if (run === refreshRun) { loading = false; $('#refresh').disabled = false; } }
}
$('#admin-login-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = event.submitter; button.disabled = true; message($('#login-message'));
  try { await api('/api/auth/login', { role: 'admin', password: $('#password').value }); $('#password').value = ''; showWorkbench(); await refresh(); }
  catch (error) { message($('#login-message'), error.message, true); }
  finally { button.disabled = false; }
});
$('#email-search').addEventListener('input', render);
$('#clear-search').addEventListener('click', () => { $('#email-search').value = ''; render(); $('#email-search').focus(); });
$('#refresh').addEventListener('click', refresh); $('#list-retry').addEventListener('click', refresh);
$('#participants').addEventListener('click', event => {
  const button = event.target.closest('[data-details]'); if (!button) return;
  const id = button.dataset.details; if (expanded.has(id)) expanded.delete(id); else expanded.add(id); render();
});
$('#participants').addEventListener('change', async event => {
  const checkbox = event.target.closest('[data-complete]'); if (!checkbox) return;
  const id = checkbox.dataset.complete, completed = checkbox.checked;
  if (pending.has(id)) return;
  const started = epoch, restoreFocus = document.activeElement === checkbox;
  revisions.set(id, (revisions.get(id) || 0) + 1);
  pending.set(id, completed); notices.delete(id); updateCompletionCell(id);
  try {
    const result = await api(`/api/admin/participants/${encodeURIComponent(id)}/completion`, { completed });
    if (started !== epoch) return;
    const index = participants.findIndex(p => p.id === id);
    if (index >= 0) participants[index] = { ...participants[index], ...result.participant };
    notices.set(id, { text: '已保存' });
  } catch (error) {
    if (started !== epoch) return;
    if (error.status === 401 || error.status === 403) { showLogin('登录已过期，请重新进入后台'); return; }
    try {
      const state = await api('/api/admin/state'), actual = state.participants.find(p => p.id === id);
      if (started !== epoch) return;
      const index = participants.findIndex(p => p.id === id);
      if (actual && index >= 0) participants[index] = actual;
      notices.set(id, actual && Boolean(actual.completedAt) === completed ? { text: '已核实保存结果' } : { text: '未能保存，请重试', error: true });
    } catch { notices.set(id, { text: '暂无法确认是否保存，请刷新名单核实', error: true }); }
  } finally {
    pending.delete(id); revisions.set(id, (revisions.get(id) || 0) + 1); updateCompletionCell(id);
    if (restoreFocus && document.activeElement === document.body) document.querySelector(`[data-complete="${CSS.escape(id)}"]`)?.focus();
  }
});
$('#toggle-teams').addEventListener('click', () => {
  const open = $('#team-panel').hidden; $('#team-panel').hidden = !open;
  $('#toggle-teams').setAttribute('aria-expanded', String(open)); $('#toggle-teams').textContent = open ? '收起组队' : '组队管理';
});
$('#team-list').addEventListener('click', async event => {
  const qualificationButton = event.target.closest('[data-team-qualification]');
  if (qualificationButton) {
    const card = qualificationButton.closest('[data-team-card]'); const team = teams.find(item => item.id === card?.dataset.teamCard);
    const qualified = qualificationButton.dataset.teamQualification === 'true';
    if (!team || !runtimeEventConfig().features.competition) return;
    if (!qualified && !window.confirm(`确认取消 ${team.code} 的参赛确认？`)) return;
    qualificationButton.disabled = true; message($('#team-message'), '正在保存…');
    try {
      await api(`/api/admin/teams/${encodeURIComponent(team.id)}/qualification`, { qualified });
      await refresh(); message($('#team-message'), qualified ? `${team.code} 已确认参赛。` : `${team.code} 已取消参赛确认。`);
    } catch (error) {
      if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
      else { message($('#team-message'), error.message, true); qualificationButton.disabled = false; }
    }
    return;
  }
  const button = event.target.closest('[data-team-action]'); if (!button) return;
  const card = button.closest('[data-team-card]'); if (!card) return;
  const team = teams.find(item => item.id === card.dataset.teamCard); if (!team) return;
  if (!runtimeEventConfig().features.teamGrouping) return;
  const labels = runtimeEventConfig().labels;
  const selected = [...card.querySelectorAll('[data-team-member]:checked')].map(input => input.value);
  if (!selected.length) { message($('#team-message'), '请先勾选至少一名成员', true); return; }
  const action = button.dataset.teamAction;
  let confirmation = '', request = null, describe = null;
  if (action === 'move') {
    const targetId = card.querySelector('[data-team-target]').value;
    const target = teams.find(item => item.id === targetId);
    if (!target) { message($('#team-message'), '请选择目标队伍', true); return; }
    confirmation = `确认将 ${selected.length} 名成员从 ${team.code} 移入 ${target.code}？\n目标队伍保留自己的 ${labels.teamCode}；如果原队伍被清空，其 ${labels.teamCode} 会释放回库存，成员改用目标队伍的资源。`;
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/move`, { memberIds: selected, targetTeamId: target.id });
    describe = result => [`已移入 ${target.code}。`, result.releasedCode ? `${labels.teamCode} ${result.releasedCode} 已释放回库存。` : '', result.targetClaimedCode ? `目标队伍领取了 ${labels.teamCode} ${result.targetClaimedCode}。` : ''].filter(Boolean).join('');
  } else if (action === 'split') {
    confirmation = `确认将 ${selected.length} 名成员从 ${team.code} 拆为新队伍？\n原队伍保留自己的 ${labels.teamCode}；新队伍会从库存自动领取一份资源（如有）。`;
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/split`, { memberIds: selected });
    describe = result => `已创建新队伍 ${result.newTeam.code}。${result.claimedCode ? `领取了 ${labels.teamCode} ${result.claimedCode}。` : `库存暂无可领取的 ${labels.teamCode}。`}`;
  } else if (action === 'dissolve') {
    confirmation = `确认将 ${team.code} 拆为单人队？\n保留 1 名成员与原队伍资源，其余成员各自新建单人队伍并尝试从库存领取资源。`;
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/dissolve`, {});
    describe = result => `已拆为单人队：保留 ${result.keptTeam.code}，新建 ${result.newTeams.length} 支队伍，领取 ${result.claimedCount} 份资源。`;
  }
  if (!request || !window.confirm(confirmation)) return;
  const controls = [...card.querySelectorAll('button, select, input')];
  controls.forEach(control => { control.disabled = true; }); message($('#team-message'), '正在保存…');
  try {
    const result = await request();
    await refresh();
    message($('#team-message'), describe(result));
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else message($('#team-message'), error.message, true);
  } finally { if (card.isConnected) controls.forEach(control => { control.disabled = false; }); }
});
$('#toggle-competition').addEventListener('click', () => {
  const config = runtimeEventConfig(); if (!config.features.competition) return;
  const open = $('#competition-panel').hidden; $('#competition-panel').hidden = !open;
  $('#toggle-competition').setAttribute('aria-expanded', String(open)); $('#toggle-competition').textContent = open ? `收起${config.labels.competition}` : config.labels.competition;
});
$('#competition-body').addEventListener('click', async event => {
  const button = event.target.closest('[data-competition-action]'); if (!button) return;
  const config = runtimeEventConfig(); if (!config.features.competition) return;
  const rules = config.competition;
  const action = button.dataset.competitionAction;
  let confirmation = '', request = null, done = '';
  if (action === 'freeze') {
    confirmation = `确认冻结当前 ${competition.qualifiedTeamIds.length} 支已确认参赛队伍？冻结后队伍成员不可变更，需先解除冻结或作废赛程。`;
    request = () => api('/api/admin/competition/freeze', {}); done = '参赛名单已冻结。';
  } else if (action === 'unfreeze') {
    confirmation = '确认解除参赛名单冻结？已确认参赛标记保留。';
    request = () => api('/api/admin/competition/unfreeze', {}); done = '已解除名单冻结。';
  } else if (action === 'generate') {
    confirmation = `确认按已冻结名单生成小组赛？每组最多 ${rules.maxTeamsPerGroup} 队，每组前 ${rules.qualifiersPerGroup} 名晋级淘汰赛。`;
    request = () => api('/api/admin/competition/generate', {}); done = '小组赛赛程已生成。';
  } else if (action === 'advance-group') {
    confirmation = '确认当前轮全部赛果无误并进入下一轮？';
    request = () => api('/api/admin/competition/advance-group-round', {}); done = '已进入小组赛下一轮。';
  } else if (action === 'knockout') {
    confirmation = '确认小组赛全部完成并生成淘汰赛？生成后小组赛赛果将锁定。';
    request = () => api('/api/admin/competition/knockout', {}); done = '淘汰赛对阵已生成。';
  } else if (action === 'advance-knockout') {
    confirmation = '确认当前淘汰赛轮次全部赛果无误并进入下一轮？';
    request = () => api('/api/admin/competition/advance-knockout-round', {}); done = '已进入淘汰赛下一轮。';
  } else if (action === 'void') {
    confirmation = '确认作废当前赛程并解除名单冻结？所有赛果将删除；已确认参赛标记保留。';
    request = () => api('/api/admin/competition/void', { reason: '工作人员作废赛程' }); done = '赛程已作废，名单冻结已解除。';
  }
  if (!request || !window.confirm(confirmation)) return;
  const controls = [...$('#competition-body').querySelectorAll('button, input')];
  controls.forEach(control => { control.disabled = true; }); message($('#competition-message'), '正在保存…');
  try { await request(); await refresh(); message($('#competition-message'), done); }
  catch (error) {
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else { message($('#competition-message'), error.message, true); controls.forEach(control => { control.disabled = false; }); }
  }
});
$('#competition-body').addEventListener('submit', async event => {
  const form = event.target.closest('.competition-match'); if (!form) return;
  event.preventDefault();
  const scoreA = Number(form.elements.scoreA.value), scoreB = Number(form.elements.scoreB.value);
  const controls = [...form.querySelectorAll('input, button')];
  controls.forEach(control => { control.disabled = true; }); message($('#competition-message'), '正在保存赛果…');
  try {
    await api(`/api/admin/competition/matches/${encodeURIComponent(form.dataset.matchId)}/result`, { scoreA, scoreB });
    await refresh(); message($('#competition-message'), '赛果已保存。');
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else { message($('#competition-message'), error.message, true); controls.forEach(control => { control.disabled = false; }); }
  }
});
$('#toggle-import').addEventListener('click', () => {
  const open = $('#import-panel').hidden; $('#import-panel').hidden = !open;
  $('#toggle-import').setAttribute('aria-expanded', String(open)); $('#toggle-import').textContent = open ? '收起导入' : copyText('importCodes');
});
$('#import-form').addEventListener('submit', async event => {
  event.preventDefault(); const file = $('#resource-file').files[0]; if (!file) return;
  const started = epoch;
  $('#import-submit').disabled = true; $('#resource-file').disabled = true; message($('#import-message'), '正在导入…');
  try {
    if (file.size > 60 * 1024) throw new Error('文件过大，请拆分为较小的 CSV 文件');
    const result = await api('/api/admin/resources/import', { csv: await file.text() });
    if (started !== epoch) return;
    message($('#import-message'), `导入成功：新增 ${result.added} 份，跳过 ${result.skipped} 份。`);
    await refresh();
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else message($('#import-message'), error.status ? error.message : `${error.message}。如无法确认结果，可重新导入同一文件。`, true);
  } finally { $('#import-submit').disabled = false; $('#resource-file').disabled = false; }
});
$('#toggle-settings').addEventListener('click', () => {
  const open = $('#settings-panel').hidden; $('#settings-panel').hidden = !open;
  $('#toggle-settings').setAttribute('aria-expanded', String(open)); $('#toggle-settings').textContent = open ? '收起配置' : '活动配置';
});
$('#settings-form').addEventListener('input', event => {
  settingsDirty = true;
  const field = event.target.closest('[data-workshop]');
  if (field) editedSettings.add(field.dataset.workshop + (event.target.matches('[data-workshop-url]') ? ':url' : ':code'));
});
$('#settings-form').addEventListener('submit', async event => {
  event.preventDefault(); const started = epoch; settingsRevision++;
  const workshops = readWorkshopSettings().map(({ id, workshopUrl, workshopCode }) => ({ id, workshopUrl, workshopCode }));
  const fields = [...$('#settings-form').querySelectorAll('input,button,textarea')];
  fields.forEach(field => { field.disabled = true; }); message($('#settings-message'), '正在保存…');
  try {
    const config = readConfigSettings();
    await api('/api/admin/event/settings', {
      config,
      resources: { workshops, gamePortalUrl: $('#portal-url').value, tutorialUrl: $('#tutorial-url').value },
    });
    if (started !== epoch) return;
    settingsDirty = false; editedSettings.clear(); message($('#settings-message'), `已保存，参与者按各自绑定的 ${runtimeEventConfig().labels.workshop} 使用入口。`); await refresh();
  } catch (error) {
    if (started !== epoch) return;
    if (error.status === 401 || error.status === 403) showLogin('登录已过期，请重新进入后台');
    else message($('#settings-message'), error.status ? error.message : `未能确认保存结果，请重试；重复保存不会改变已分配的 ${runtimeEventConfig().labels.teamCode}。`, true);
  } finally { fields.forEach(field => { field.disabled = false; }); }
});
$('#logout').addEventListener('click', async () => {
  $('#logout').disabled = true;
  try { await api('/api/auth/logout', {}); showLogin(); }
  catch (error) { message($('#list-message'), error.message, true); }
  finally { $('#logout').disabled = false; }
});
async function boot() {
  $('#boot-retry').hidden = true; message($('#boot-message'), '正在加载…');
  try {
    await loadConfig(); applyFeatureVisibility(); let me;
    try { me = await api('/api/me'); } catch (error) { if (error.status !== 401) throw error; }
    message($('#boot-message'));
    if (me?.role === 'admin') { showWorkbench(); await refresh(); } else showLogin();
  } catch (error) { message($('#boot-message'), error.message, true); $('#boot-retry').hidden = false; }
}
$('#boot-retry').addEventListener('click', boot); boot();
