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
    return `<fieldset class="workshop-setting" data-workshop="${esc(w.id)}" data-position="${w.position}" ><legend>${esc(copyText('workshopEntryLabel'))}</legend><div class="settings-fields"><div><label for="${esc(urlId)}">${esc(copyText('workshopUrlLabel'))}</label><input id="${esc(urlId)}" data-workshop-url type="url" ${w.workshopUrl ? 'required' : ''} maxlength="2048" autocomplete="off" value="${esc(w.workshopUrl)}"></div><div><label for="${esc(codeId)}">${esc(copyText('eventCodeOptionalLabel'))}</label><input id="${esc(codeId)}" data-workshop-code type="text" maxlength="256" autocomplete="off" value="${esc(w.workshopCode)}"><p class="hint">${esc(copyText('uiEventCodeHint'))}</p></div></div></fieldset>`;
  }).join('');
}
const THEME_FIELDS = {
  primary: 'uiThemePrimary', primaryStrong: 'uiThemePrimaryStrong', primaryDeep: 'uiThemePrimaryDeep', accent: 'uiThemeAccent',
  accentSoft: 'uiThemeAccentSoft', onPrimary: 'uiThemeOnPrimary', onAccent: 'uiThemeOnAccent', surface: 'uiThemeSurface',
  surfaceAlt: 'uiThemeSurfaceAlt', card: 'uiThemeCard', text: 'uiThemeText', muted: 'uiThemeMuted', border: 'uiThemeBorder', danger: 'uiThemeDanger',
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
    .map(([key, copyKey]) => { const label = copyText(copyKey); return `<label class="theme-field"><span>${esc(label)}</span><input type="color" data-theme="${key}" value="${esc(config.theme[key])}" aria-label="${esc(label)}"></label>`; }).join('');
  $('#labels-json').value = JSON.stringify(config.labels, null, 2);
  $('#copy-json').value = JSON.stringify(config.copy, null, 2);
}
function readJsonObject(selector, label) {
  let value;
  try { value = JSON.parse($(selector).value); } catch { throw new Error(copyText('uiJsonInvalid', { label })); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(copyText('uiJsonObject', { label }));
  return value;
}
function readConfigSettings() {
  return {
    brand: { name: $('#brand-name').value, label: $('#brand-label').value },
    labels: readJsonObject('#labels-json', copyText('uiLabelsJson')),
    copy: readJsonObject('#copy-json', copyText('uiCopyJson')),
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
  return `<label class="completion-label"><input type="checkbox" data-complete="${esc(person.id)}" aria-label="${esc(copyText('uiConfirmCompleteAria', { email: person.email }))}" ${checked ? 'checked' : ''} ${saving || !person.resource ? 'disabled' : ''}><span>${esc(saving ? copyText('uiSavingInline') : checked ? copyText('uiCompleted') : copyText('uiIncomplete'))}</span></label><p class="row-message ${notice?.error ? 'error' : ''}" role="status">${esc(!person.resource ? copyText('uiCanCompleteHint') : notice?.text || '')}</p>`;
}
function render() {
  const focused = document.activeElement;
  const focusId = focused?.dataset.complete || focused?.dataset.details;
  const focusType = focused?.dataset.complete ? 'complete' : 'details';
  const query = $('#email-search').value.trim().toLowerCase();
  const visible = participants.filter(person => person.email.includes(query));
  $('#participants').innerHTML = visible.map(person => `<tr class="participant-row" data-id="${esc(person.id)}"><td class="email">${esc(person.email)}<small class="team-code">${esc(teams.find(team => team.id === person.teamId)?.code || '')}</small></td><td class="resource-cell">${person.resource ? `<code>${esc(person.resource.gamePortalCode)}</code><a class="resource-workshop" href="${esc(person.resource.workshopUrl)}" target="_blank" rel="noopener noreferrer">${esc(copyText('workshopLinkLabel'))} ↗</a><button type="button" class="text-button" data-details="${esc(person.id)}" aria-expanded="${expanded.has(person.id)}" aria-controls="detail-${esc(person.id)}">${esc(expanded.has(person.id) ? copyText('uiCollapse') : copyText('uiView'))}</button>` : `<span class="hint">${esc(copyText('uiUnassigned'))}</span>`}</td><td class="completion-cell">${completionContent(person)}</td></tr>${person.resource && expanded.has(person.id) ? `<tr id="detail-${esc(person.id)}"><td colspan="3" class="resource-detail"><div class="detail-cards">${resourceCards(person.resource)}</div></td></tr>` : ''}`).join('');
  $('#participants-table').hidden = !visible.length;
  if (loaded && !listError) message($('#list-message'), visible.length ? '' : participants.length ? copyText('uiNoSearchMatch') : copyText('uiNoParticipants'));
  $('#clear-search').hidden = !loaded || !query || Boolean(visible.length);
  $('#count').textContent = loaded ? query ? copyText('uiMatchCount', { count: visible.length }) : copyText('uiParticipantCount', { count: participants.length }) : '';
  if (focusId) document.querySelector(`[data-${focusType}="${CSS.escape(focusId)}"]`)?.focus();
}
function updateCompletionCell(id) {
  const person = participants.find(p => p.id === id), row = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!person || !row) return;
  const cell = row.querySelector('.completion-cell'), checkbox = cell.querySelector('input');
  const saving = pending.has(id), checked = saving ? pending.get(id) : Boolean(person.completedAt);
  checkbox.checked = checked; checkbox.disabled = saving || !person.resource;
  cell.querySelector('label span').textContent = saving ? copyText('uiSavingInline') : checked ? copyText('uiCompleted') : copyText('uiIncomplete');
  const notice = notices.get(id);
  message(cell.querySelector('.row-message'), !person.resource ? copyText('uiCanCompleteHint') : notice?.text || '', Boolean(notice?.error));
}
function renderTeams() {
  const teamList = $('#team-list'), auditList = $('#team-audit');
  const config = runtimeEventConfig(); const labels = config.labels, features = config.features;
  const tournament = competition?.tournament, frozenIds = competition?.frozenTeamIds || [];
  teamList.innerHTML = teams.map(team => {
    const options = teams.filter(other => other.id !== team.id)
      .map(other => `<option value="${esc(other.id)}">${esc(other.code)} (${esc(copyText('uiMembersCount', { count: other.members.length }))})</option>`).join('');
    const locked = Boolean(tournament || frozenIds.includes(team.id));
    const groupingDisabled = locked || !features.teamGrouping;
    const members = team.members.map(member => `<li><label class="team-member"><input type="checkbox" data-team-member value="${esc(member.id)}"><span>${esc(member.email)}</span></label></li>`).join('');
    const qualificationLabel = team.qualifiedAt ? copyText('uiQualifiedYes') : team.resource ? copyText('uiQualifiedNo') : copyText('uiNoResourceNoQualify');
    const qualificationButton = `<button type="button" class="button quiet" data-team-qualification="${team.qualifiedAt ? 'false' : 'true'}" ${!features.competition || locked || (!team.qualifiedAt && !team.resource) ? 'disabled' : ''}>${esc(team.qualifiedAt ? copyText('uiCancelQualification') : copyText('uiConfirmQualification'))}</button>`;
    const qualificationLine = features.competition ? `<div class="qualification-line"><span>${esc(qualificationLabel)}</span>${qualificationButton}</div>` : '';
    return `<article class="team-manage-card" data-team-card="${esc(team.id)}"><header><h3>${esc(labels.team)} ${esc(team.code)}<small>${esc(copyText('uiMembersCount', { count: team.members.length }))}</small></h3><span>${team.resource ? `${esc(labels.teamCode)} <code>${esc(team.resource.gamePortalCode)}</code>` : esc(copyText('uiNoResource'))}</span></header>${qualificationLine}<ul>${members}</ul><div class="team-actions"><select data-team-target aria-label="${esc(copyText('uiSelectTargetAria', { code: team.code }))}" ${!options || groupingDisabled ? 'disabled' : ''}>${options || `<option value="">${esc(copyText('uiNoOtherTeam'))}</option>`}</select><button type="button" class="button quiet" data-team-action="move" ${!options || groupingDisabled ? 'disabled' : ''}>${esc(copyText('uiMoveToSelected'))}</button><button type="button" class="button quiet" data-team-action="split" ${groupingDisabled ? 'disabled' : ''}>${esc(copyText('uiSplitSelected'))}</button><button type="button" class="button quiet" data-team-action="dissolve" ${team.members.length > 1 && !groupingDisabled ? '' : 'disabled'}>${esc(copyText('uiDissolveSingles'))}</button></div></article>`;
  }).join('') || `<p class="hint">${esc(copyText('uiNoTeams'))}</p>`;
  auditList.innerHTML = teamAudit.length ? teamAudit.slice(0, 12).map(entry => `<li><time>${esc(new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false }))}</time><span>${esc(entry.detail)}</span></li>`).join('') : `<li class="hint">${esc(copyText('uiNoAudit'))}</li>`;
}
function standingsTable(rows) {
  const headers = ['uiColTeam', 'uiColPlayed', 'uiColWon', 'uiColDrawn', 'uiColLost', 'uiColDiff', 'uiColPoints'].map(key => `<th>${esc(copyText(key))}</th>`).join('');
  return `<table class="standings"><thead><tr>${headers}</tr></thead><tbody>${rows.map(row => `<tr><td>${esc(row.label)}</td><td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td><td>${row.goalDifference > 0 ? '+' : ''}${row.goalDifference}</td><td>${row.points}</td></tr>`).join('')}</tbody></table>`;
}
function competitionMatchLabel(match) {
  if (match.stage === 'group') return copyText('uiGroupRoundMatch', { group: match.groupId, round: match.round });
  if (match.placement === 'final') return copyText('displayFinal');
  if (match.placement === 'third_place') return copyText('displayThirdPlace');
  return copyText('uiKnockoutRound', { round: match.round });
}
function competitionMatchForm(match) {
  return `<form class="competition-match" data-match-id="${esc(match.id)}"><div class="match-copy"><small>${esc(competitionMatchLabel(match))}</small><strong>${esc(match.teamALabel)} vs ${esc(match.teamBLabel)}</strong></div><input type="number" name="scoreA" min="0" max="999" step="1" required aria-label="${esc(copyText('uiMatchScoreAria', { team: match.teamALabel }))}" value="${match.status === 'completed' ? match.scoreA : ''}"><span class="score-sep">:</span><input type="number" name="scoreB" min="0" max="999" step="1" required aria-label="${esc(copyText('uiMatchScoreAria', { team: match.teamBLabel }))}" value="${match.status === 'completed' ? match.scoreB : ''}"><button type="submit" class="button quiet">${esc(copyText('uiSaveResult'))}</button></form>`;
}
function renderCompetition() {
  const body = $('#competition-body'); if (!body) return;
  const config = runtimeEventConfig(); const rules = config.competition;
  if (!config.features.competition) { body.innerHTML = ''; return; }
  const c = competition || { frozenTeamIds: [], qualifiedTeamIds: [], tournament: null };
  const t = c.tournament, frozen = c.frozenTeamIds || [], qualified = c.qualifiedTeamIds || [];
  let status = copyText('uiStatusQualified', { count: qualified.length });
  if (t) status = t.status === 'group' ? copyText('uiStatusGroup', { round: t.currentGroupRound, total: t.totalGroupRounds }) : copyText('uiStatusKnockout', { round: t.currentKnockoutRound, total: t.totalKnockoutRounds });
  else if (c.frozenAt) status = copyText('uiStatusFrozen', { count: frozen.length });
  const button = (action, label, disabled = false) => `<button type="button" class="button quiet" data-competition-action="${action}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
  const actions = [];
  let matches = [];
  if (!t) {
    if (!c.frozenAt) actions.push(button('freeze', copyText('uiFreezeButton', { count: qualified.length }), qualified.length < rules.minTeams || qualified.length > rules.maxTeams));
    else { actions.push(button('generate', copyText('uiGenerateButton'))); actions.push(button('unfreeze', copyText('uiUnfreezeButton'))); }
  } else {
    actions.push(button('void', copyText('uiVoidButton')));
    if (t.status === 'group') {
      matches = (t.matches || []).filter(match => match.stage === 'group' && match.round === t.currentGroupRound);
      const done = matches.length > 0 && matches.every(match => match.status === 'completed');
      if (done && t.currentGroupRound < t.totalGroupRounds) actions.push(button('advance-group', copyText('uiAdvanceGroupButton', { round: t.currentGroupRound })));
      if (done && t.currentGroupRound >= t.totalGroupRounds) actions.push(button('knockout', copyText('uiKnockoutButton')));
    } else {
      matches = (t.knockoutMatches || []).filter(match => match.round === t.currentKnockoutRound);
      const done = matches.length > 0 && matches.every(match => match.status === 'completed');
      if (done && t.currentKnockoutRound < t.totalKnockoutRounds) actions.push(button('advance-knockout', copyText('uiAdvanceKnockoutButton', { round: t.currentKnockoutRound })));
      if (done && t.currentKnockoutRound >= t.totalKnockoutRounds) status += copyText('uiAllDoneSuffix');
    }
  }
  const groups = t?.groups?.length ? `<div class="competition-groups">${t.groups.map(group => `<section class="competition-group"><h4>${esc(copyText('uiGroupLabel', { group: group.id }))}</h4>${standingsTable(group.standings)}</section>`).join('')}</div>` : '';
  const matchList = t ? `<h3>${esc(t.status === 'group' ? copyText('uiRoundHeadingGroup', { round: t.currentGroupRound }) : copyText('uiRoundHeadingKnockout', { round: t.currentKnockoutRound }))}</h3>${matches.length ? `<div class="competition-matches">${matches.map(competitionMatchForm).join('')}</div>` : `<p class="competition-empty">${esc(copyText('uiNoMatchesThisRound'))}</p>`}` : '';
  body.innerHTML = `<p class="competition-status">${esc(status)}</p><div class="competition-actions">${actions.join('')}</div>${groups}${matchList}`;
}
async function refresh() {
  const run = ++refreshRun, settingsVersion = settingsRevision; loading = true; $('#refresh').disabled = true; $('#list-retry').hidden = true;
  const started = epoch, snapshotRevisions = new Map(revisions);
  message($('#list-message'), copyText('uiLoadList'));
  try {
    const state = await api('/api/admin/state');
    if (started !== epoch || run !== refreshRun || settingsVersion !== settingsRevision) return;
    const settings = state.settings;
    if (settings?.config) setRuntimeConfig(settings.config);
    const labels = runtimeEventConfig().labels;
    const resources = settings.resources;
    const { total, assigned, remaining } = state.inventory;
    $('#inventory').textContent = copyText('uiInventorySummary', { total, assigned, remaining });
    $('#settings-summary').textContent = resources.resourcesReady ? '' : !resources.gamePortalUrl ? copyText('uiSettingsSummaryPortal') : copyText('uiSettingsSummaryImport');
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
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else { listError = true; message($('#list-message'), copyText('uiLoadListFailed'), true); $('#list-retry').hidden = false; }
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
    notices.set(id, { text: copyText('uiSaved') });
  } catch (error) {
    if (started !== epoch) return;
    if (error.status === 401 || error.status === 403) { showLogin(copyText('uiSessionExpired')); return; }
    try {
      const state = await api('/api/admin/state'), actual = state.participants.find(p => p.id === id);
      if (started !== epoch) return;
      const index = participants.findIndex(p => p.id === id);
      if (actual && index >= 0) participants[index] = actual;
      notices.set(id, actual && Boolean(actual.completedAt) === completed ? { text: copyText('uiVerifiedSaved') } : { text: copyText('uiSaveFailed'), error: true });
    } catch { notices.set(id, { text: copyText('uiSaveUnknown'), error: true }); }
  } finally {
    pending.delete(id); revisions.set(id, (revisions.get(id) || 0) + 1); updateCompletionCell(id);
    if (restoreFocus && document.activeElement === document.body) document.querySelector(`[data-complete="${CSS.escape(id)}"]`)?.focus();
  }
});
$('#toggle-teams').addEventListener('click', () => {
  const open = $('#team-panel').hidden; $('#team-panel').hidden = !open;
  $('#toggle-teams').setAttribute('aria-expanded', String(open)); $('#toggle-teams').textContent = open ? copyText('uiCollapseTeams') : runtimeEventConfig().labels.teamManagement;
});
$('#team-list').addEventListener('click', async event => {
  const qualificationButton = event.target.closest('[data-team-qualification]');
  if (qualificationButton) {
    const card = qualificationButton.closest('[data-team-card]'); const team = teams.find(item => item.id === card?.dataset.teamCard);
    const qualified = qualificationButton.dataset.teamQualification === 'true';
    if (!team || !runtimeEventConfig().features.competition) return;
    if (!qualified && !window.confirm(copyText('uiConfirmCancelQualification', { code: team.code }))) return;
    qualificationButton.disabled = true; message($('#team-message'), copyText('uiSaving'));
    try {
      await api(`/api/admin/teams/${encodeURIComponent(team.id)}/qualification`, { qualified });
      await refresh(); message($('#team-message'), qualified ? copyText('uiQualifiedDone', { code: team.code }) : copyText('uiUnqualifiedDone', { code: team.code }));
    } catch (error) {
      if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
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
  if (!selected.length) { message($('#team-message'), copyText('uiSelectMember'), true); return; }
  const action = button.dataset.teamAction;
  let confirmation = '', request = null, describe = null;
  if (action === 'move') {
    const targetId = card.querySelector('[data-team-target]').value;
    const target = teams.find(item => item.id === targetId);
    if (!target) { message($('#team-message'), copyText('uiSelectTargetTeam'), true); return; }
    confirmation = copyText('uiMoveConfirm', { count: selected.length, source: team.code, target: target.code });
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/move`, { memberIds: selected, targetTeamId: target.id });
    describe = result => [copyText('uiMovedTo', { code: target.code }), result.releasedCode ? copyText('uiCodeReleased', { code: result.releasedCode }) : '', result.targetClaimedCode ? copyText('uiTargetClaimed', { code: result.targetClaimedCode }) : ''].filter(Boolean).join('');
  } else if (action === 'split') {
    confirmation = copyText('uiSplitConfirm', { count: selected.length, code: team.code });
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/split`, { memberIds: selected });
    describe = result => `${copyText('uiTeamCreated', { code: result.newTeam.code })}${result.claimedCode ? copyText('uiClaimedCode', { code: result.claimedCode }) : copyText('uiNoCodeAvailable')}`;
  } else if (action === 'dissolve') {
    confirmation = copyText('uiDissolveConfirm', { code: team.code });
    request = () => api(`/api/admin/teams/${encodeURIComponent(team.id)}/dissolve`, {});
    describe = result => copyText('uiDissolveDone', { kept: result.keptTeam.code, count: result.newTeams.length, claimed: result.claimedCount });
  }
  if (!request || !window.confirm(confirmation)) return;
  const controls = [...card.querySelectorAll('button, select, input')];
  controls.forEach(control => { control.disabled = true; }); message($('#team-message'), copyText('uiSaving'));
  try {
    const result = await request();
    await refresh();
    message($('#team-message'), describe(result));
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else message($('#team-message'), error.message, true);
  } finally { if (card.isConnected) controls.forEach(control => { control.disabled = false; }); }
});
$('#toggle-competition').addEventListener('click', () => {
  const config = runtimeEventConfig(); if (!config.features.competition) return;
  const open = $('#competition-panel').hidden; $('#competition-panel').hidden = !open;
  $('#toggle-competition').setAttribute('aria-expanded', String(open)); $('#toggle-competition').textContent = open ? copyText('uiCollapseCompetition') : config.labels.competition;
});
$('#competition-body').addEventListener('click', async event => {
  const button = event.target.closest('[data-competition-action]'); if (!button) return;
  const config = runtimeEventConfig(); if (!config.features.competition) return;
  const rules = config.competition;
  const action = button.dataset.competitionAction;
  let confirmation = '', request = null, done = '';
  if (action === 'freeze') {
    confirmation = copyText('uiConfirmFreeze', { count: competition.qualifiedTeamIds.length });
    request = () => api('/api/admin/competition/freeze', {}); done = copyText('uiFreezeDone');
  } else if (action === 'unfreeze') {
    confirmation = copyText('uiConfirmUnfreeze');
    request = () => api('/api/admin/competition/unfreeze', {}); done = copyText('uiUnfreezeDone');
  } else if (action === 'generate') {
    confirmation = copyText('uiConfirmGenerate', { maxPerGroup: rules.maxTeamsPerGroup, qualifiers: rules.qualifiersPerGroup });
    request = () => api('/api/admin/competition/generate', {}); done = copyText('uiGenerateDone');
  } else if (action === 'advance-group') {
    confirmation = copyText('uiConfirmAdvanceGroup');
    request = () => api('/api/admin/competition/advance-group-round', {}); done = copyText('uiAdvanceGroupDone');
  } else if (action === 'knockout') {
    confirmation = copyText('uiConfirmKnockout');
    request = () => api('/api/admin/competition/knockout', {}); done = copyText('uiKnockoutDone');
  } else if (action === 'advance-knockout') {
    confirmation = copyText('uiConfirmAdvanceKnockout');
    request = () => api('/api/admin/competition/advance-knockout-round', {}); done = copyText('uiAdvanceKnockoutDone');
  } else if (action === 'void') {
    confirmation = copyText('uiConfirmVoid');
    request = () => api('/api/admin/competition/void', { reason: copyText('uiVoidReason') }); done = copyText('uiVoidDone');
  }
  if (!request || !window.confirm(confirmation)) return;
  const controls = [...$('#competition-body').querySelectorAll('button, input')];
  controls.forEach(control => { control.disabled = true; }); message($('#competition-message'), copyText('uiSaving'));
  try { await request(); await refresh(); message($('#competition-message'), done); }
  catch (error) {
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else { message($('#competition-message'), error.message, true); controls.forEach(control => { control.disabled = false; }); }
  }
});
$('#competition-body').addEventListener('submit', async event => {
  const form = event.target.closest('.competition-match'); if (!form) return;
  event.preventDefault();
  const scoreA = Number(form.elements.scoreA.value), scoreB = Number(form.elements.scoreB.value);
  const controls = [...form.querySelectorAll('input, button')];
  controls.forEach(control => { control.disabled = true; }); message($('#competition-message'), copyText('uiSavingResult'));
  try {
    await api(`/api/admin/competition/matches/${encodeURIComponent(form.dataset.matchId)}/result`, { scoreA, scoreB });
    await refresh(); message($('#competition-message'), copyText('uiSavedResult'));
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else { message($('#competition-message'), error.message, true); controls.forEach(control => { control.disabled = false; }); }
  }
});
$('#toggle-import').addEventListener('click', () => {
  const open = $('#import-panel').hidden; $('#import-panel').hidden = !open;
  $('#toggle-import').setAttribute('aria-expanded', String(open)); $('#toggle-import').textContent = open ? copyText('uiCollapseImport') : copyText('importCodes');
});
$('#import-form').addEventListener('submit', async event => {
  event.preventDefault(); const file = $('#resource-file').files[0]; if (!file) return;
  const started = epoch;
  $('#import-submit').disabled = true; $('#resource-file').disabled = true; message($('#import-message'), copyText('uiImporting'));
  try {
    if (file.size > 60 * 1024) throw new Error(copyText('uiFileTooLarge'));
    const result = await api('/api/admin/resources/import', { csv: await file.text() });
    if (started !== epoch) return;
    message($('#import-message'), copyText('uiImportResult', { added: result.added, skipped: result.skipped }));
    await refresh();
  } catch (error) {
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else message($('#import-message'), error.status ? error.message : copyText('uiImportUnknown', { message: error.message }), true);
  } finally { $('#import-submit').disabled = false; $('#resource-file').disabled = false; }
});
$('#toggle-settings').addEventListener('click', () => {
  const open = $('#settings-panel').hidden; $('#settings-panel').hidden = !open;
  $('#toggle-settings').setAttribute('aria-expanded', String(open)); $('#toggle-settings').textContent = open ? copyText('uiCollapseSettings') : runtimeEventConfig().labels.eventSettings;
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
  fields.forEach(field => { field.disabled = true; }); message($('#settings-message'), copyText('uiSaving'));
  try {
    const config = readConfigSettings();
    await api('/api/admin/event/settings', {
      config,
      resources: { workshops, gamePortalUrl: $('#portal-url').value, tutorialUrl: $('#tutorial-url').value },
    });
    if (started !== epoch) return;
    settingsDirty = false; editedSettings.clear(); message($('#settings-message'), copyText('uiSettingsSaved')); await refresh();
  } catch (error) {
    if (started !== epoch) return;
    if (error.status === 401 || error.status === 403) showLogin(copyText('uiSessionExpired'));
    else message($('#settings-message'), error.status ? error.message : copyText('uiSettingsSaveUnknown'), true);
  } finally { fields.forEach(field => { field.disabled = false; }); }
});
$('#logout').addEventListener('click', async () => {
  $('#logout').disabled = true;
  try { await api('/api/auth/logout', {}); showLogin(); }
  catch (error) { message($('#list-message'), error.message, true); }
  finally { $('#logout').disabled = false; }
});
async function boot() {
  $('#boot-retry').hidden = true; message($('#boot-message'), copyText('uiLoading'));
  try {
    await loadConfig(); applyFeatureVisibility(); let me;
    try { me = await api('/api/me'); } catch (error) { if (error.status !== 401) throw error; }
    message($('#boot-message'));
    if (me?.role === 'admin') { showWorkbench(); await refresh(); } else showLogin();
  } catch (error) { message($('#boot-message'), error.message, true); $('#boot-retry').hidden = false; }
}
$('#boot-retry').addEventListener('click', boot); boot();
