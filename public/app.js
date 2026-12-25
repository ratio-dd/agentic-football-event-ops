import { $, api, message, escapeHtml as esc, resourceCards, installCopy, loadConfig, runtimeEventConfig, copyText } from './shared.js';
installCopy();
let challenge = null, resendAt = 0, timer = null, busy = false, epoch = 0, authMode = null;
function setBusy(value) {
  busy = value;
  for (const id of ['#send-otp', '#verify-otp', '#change-email']) $(id).disabled = value;
  tick();
}
function tick() {
  const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
  $('#resend-otp').disabled = busy || seconds > 0;
  $('#resend-otp').textContent = seconds ? `${seconds} 秒后可重新发送` : '重新发送';
}
function login(text = '') {
  epoch++;
  $('#participant-panel').hidden = true; $('#auth-panel').hidden = false;
  $('#email-form').hidden = false; $('#verify-panel').hidden = true;
  $('#resources').replaceChildren(); $('#participant-email').textContent = '';
  $('#otp').value = ''; challenge = null; clearInterval(timer); setBusy(false);
  message($('#auth-message'), text, Boolean(text));
}
function showTeam(team) {
  const members = team?.members || [];
  $('#team-panel').hidden = !members.length;
  $('#team-summary').textContent = members.length ? `队伍 ${team.code} · ${members.length} 人` : '';
  $('#team-members').innerHTML = members.map(member => `<li>${esc(member.email)}</li>`).join('');
}
function matchLabel(match) {
  if (match.stage === 'group') return `${match.groupId} 组 · 第 ${match.round} 轮`;
  if (match.placement === 'final') return copyText('displayFinal');
  if (match.placement === 'third_place') return copyText('displayThirdPlace');
  return `淘汰赛第 ${match.round} 轮`;
}
function showCompetition(competition) {
  const panel = $('#schedule-panel');
  panel.hidden = !competition?.qualified;
  if (!competition?.qualified) return;
  const tournament = competition.tournament;
  if (!tournament) { $('#schedule-summary').textContent = `已确认参赛，等待${runtimeEventConfig().labels.staff}生成赛程。`; $('#schedule-body').innerHTML = ''; return; }
  $('#schedule-summary').textContent = tournament.status === 'knockout' ? '小组赛已完成，进入淘汰赛。' : `小组赛进行中${tournament.currentGroupRound ? ` · 当前第 ${tournament.currentGroupRound} 轮` : ''}`;
  const standings = tournament.group?.standings?.length ? `<h3>${esc(tournament.group.id)} 组积分</h3><table class="standings"><thead><tr><th>队伍</th><th>赛</th><th>胜</th><th>平</th><th>负</th><th>净胜</th><th>分</th></tr></thead><tbody>${tournament.group.standings.map(row => `<tr><td>${esc(row.label)}</td><td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td><td>${row.goalDifference > 0 ? '+' : ''}${row.goalDifference}</td><td>${row.points}</td></tr>`).join('')}</tbody></table>` : '';
  const matches = tournament.matches.length ? `<h3>对阵</h3><ul class="match-list">${tournament.matches.map(match => `<li><span>${esc(matchLabel(match))}</span><strong>${esc(match.teamALabel)} vs ${esc(match.teamBLabel)}</strong><em>${match.status === 'completed' ? `${match.scoreA} : ${match.scoreB}` : '待进行'}</em></li>`).join('')}</ul>` : '';
  $('#schedule-body').innerHTML = standings + matches || '<p class="hint">淘汰赛对阵尚未生成。</p>';
}
function showIdentity(view) {
  $('#auth-panel').hidden = true; $('#participant-panel').hidden = false;
  $('#participant-email').textContent = view.participant.email;
  showTeam(view.team);
  showCompetition(view.competition);
  clearInterval(timer);
}
function resourceState(text, label) {
  $('#resources').replaceChildren();
  const panel = document.createElement('div'); panel.className = 'empty';
  const p = document.createElement('p'); p.textContent = text; panel.append(p);
  if (label) { const button = document.createElement('button'); button.className = 'button quiet'; button.textContent = label; button.type = 'button'; button.onclick = acquire; panel.append(button); }
  $('#resources').append(panel);
}
async function acquire() {
  const started = epoch;
  resourceState('正在准备你的资源…');
  try {
    const view = await api('/api/me/resource', {});
    if (started !== epoch) return;
    showIdentity(view);
    if (view.resource) $('#resources').innerHTML = resourceCards(view.resource, view.event.tutorialUrl);
    else resourceState(view.event.resourcesReady ? `资源暂时已领完，请联系${runtimeEventConfig().labels.staff}` : `活动入口尚未配置，请联系${runtimeEventConfig().labels.staff}`, '刷新资源');
  } catch (error) {
    if (started !== epoch) return;
    if (error.status === 401) login(authMode === 'email' ? '会话已过期，请重新填写原邮箱。原资源会保留。' : '登录已过期，请重新验证邮箱。原资源会保留。');
    else resourceState('暂时无法获取资源，请重试', '重试');
  }
}
async function requestOtp() {
  setBusy(true); message($('#auth-message'));
  try {
    challenge = await api('/api/auth/otp/request', { email: $('#email').value });
    $('#email').value = challenge.email; $('#challenge-email').textContent = challenge.email;
    $('#email-form').hidden = true; $('#verify-panel').hidden = false;
    $('#demo-code-hint').hidden = !challenge.demoCode; $('#demo-code').textContent = challenge.demoCode || '';
    $('#otp').value = ''; $('#otp').focus(); resendAt = Date.now() + challenge.retryAfterSeconds * 1000;
    clearInterval(timer); timer = setInterval(tick, 250);
  } catch (error) { message($('#auth-message'), error.message, true); }
  finally { setBusy(false); }
}
$('#email-form').addEventListener('submit', event => {
  event.preventDefault(); if (busy) return;
  if (authMode === 'email') finishLogin('/api/auth/email', { email: $('#email').value });
  else requestOtp();
});
$('#resend-otp').addEventListener('click', requestOtp);
$('#change-email').addEventListener('click', () => { login(); $('#email').focus(); });
async function finishLogin(path, data) {
  setBusy(true); message($('#auth-message'));
  try {
    const view = await api(path, data);
    showIdentity(view);
    if (view.resource) $('#resources').innerHTML = resourceCards(view.resource, view.event.tutorialUrl);
    else resourceState(view.event.resourcesReady ? `资源暂时已领完，请联系${runtimeEventConfig().labels.staff}` : `活动入口尚未配置，请联系${runtimeEventConfig().labels.staff}`, '刷新资源');
  } catch (error) {
    if (error.code === 'ALLOCATION_RETRY' || !error.status) {
      try { const view = await api('/api/me'); if (view.role === 'participant') { showIdentity(view); resourceState('暂时无法获取资源，请重试', '重试'); return; } } catch { /* Keep the login form when the session cannot be recovered. */ }
    }
    message($('#auth-message'), error.message, true);
  } finally { setBusy(false); }
}
$('#otp-form').addEventListener('submit', event => {
  event.preventDefault(); if (!challenge || busy) return;
  finishLogin('/api/auth/otp/verify', { challengeId: challenge.challengeId, code: $('#otp').value.trim() });
});
$('#logout').addEventListener('click', async () => {
  $('#logout').disabled = true;
  try { await api('/api/auth/logout', {}); login(); }
  catch (error) { resourceState(error.message, '重试'); }
  finally { $('#logout').disabled = false; }
});
async function boot() {
  $('#boot-retry').hidden = true; message($('#boot-message'), '正在加载…');
  try {
    const config = await loadConfig(); authMode = config.authMode;
    $('#send-otp').textContent = authMode === 'email' ? '领取资源' : '发送验证码';
    $('#auth-intro').textContent = authMode === 'email' ? copyText('emailLoginIntro') : copyText('loginIntro');
    let view;
    try { view = await api('/api/me'); } catch (error) { if (error.status !== 401) throw error; }
    message($('#boot-message'));
    if (view?.role === 'participant') { showIdentity(view); await acquire(); } else login();
  } catch (error) { message($('#boot-message'), error.message, true); $('#boot-retry').hidden = false; }
}
$('#boot-retry').addEventListener('click', boot);
boot();
