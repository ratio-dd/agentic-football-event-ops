const root = document.querySelector('#display-app');
const basePath = document.querySelector('meta[name=app-base-path]')?.content || '';
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

let latestData = null;
let selectedView = null;

function roundLabel(round, totalRounds) {
  const entrants = 2 ** Math.max(1, totalRounds - round + 1);
  if (entrants === 2) return '冠亚军决赛';
  if (entrants === 4) return '半决赛';
  if (entrants === 8) return '1/4 决赛';
  if (entrants === 16) return '1/8 决赛';
  return `1/${entrants / 2} 决赛`;
}
function matchLabel(match) {
  if (match.stage === 'group') return `${match.groupId} 组 · 第 ${match.round} 轮`;
  if (match.placement === 'final') return '冠亚军决赛';
  if (match.placement === 'third_place') return '三四名决赛';
  return roundLabel(match.round, latestData?.tournament?.totalKnockoutRounds || match.round);
}
function standingsTable(group) {
  return `<section class="display-group"><h2>${esc(group.id)} 组积分榜</h2><table><thead><tr><th>队伍</th><th>赛</th><th>胜</th><th>平</th><th>负</th><th>净胜</th><th>分</th></tr></thead><tbody>${group.standings.map(row => `<tr><td>${esc(row.label)}</td><td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td><td>${row.goalDifference > 0 ? '+' : ''}${row.goalDifference}</td><td><strong>${row.points}</strong></td></tr>`).join('')}</tbody></table></section>`;
}
function matchLine(match) {
  const score = match.status === 'completed' ? `${match.scoreA} : ${match.scoreB}` : 'vs';
  return `<li><span>${esc(match.teamALabel)} <strong>${score}</strong> ${esc(match.teamBLabel)}</span><small>${esc(matchLabel(match))} · ${match.status === 'completed' ? '已结束' : '待进行'}</small></li>`;
}
function viewSwitch(available, activeView) {
  return `<nav class="display-view-switch" aria-label="现场大屏视图"><button type="button" data-display-view="overview" aria-pressed="${activeView === 'overview'}">现场进程</button><button type="button" data-display-view="bracket" aria-pressed="${activeView === 'bracket'}" ${available ? '' : 'disabled'}>淘汰赛对阵图</button></nav>`;
}
function header(data, tournament, activeView, bracketAvailable) {
  const title = activeView === 'bracket' ? '淘汰赛晋级图' : tournament.status === 'knockout' ? '淘汰赛' : `小组赛 · 第 ${tournament.currentGroupRound} / ${tournament.totalGroupRounds} 轮`;
  return `<header class="display-header"><div><p>${esc(data.event?.name || 'AGENTIC FOOTBALL')}</p><h1>${esc(title)}</h1></div><div class="display-header-actions"><span>现场大屏 · 自动更新</span>${viewSwitch(bracketAvailable, activeView)}</div></header>`;
}
function overview(tournament) {
  const currentRound = tournament.status === 'knockout' ? tournament.currentKnockoutRound : tournament.currentGroupRound;
  const currentMatches = tournament.status === 'knockout'
    ? tournament.knockoutMatches.filter(match => match.round === currentRound)
    : tournament.matches.filter(match => match.stage === 'group' && match.round === currentRound);
  const next = currentMatches.find(match => match.status !== 'completed');
  const results = currentMatches.filter(match => match.status === 'completed');
  const allMatches = [...tournament.matches, ...tournament.knockoutMatches];
  let nextText = '等待工作人员生成赛程';
  if (next) nextText = `${matchLabel(next)} · ${next.teamALabel} vs ${next.teamBLabel}`;
  else if (allMatches.length && allMatches.every(match => match.status === 'completed')) nextText = '全部比赛已结束';
  else if (tournament.status === 'group' && tournament.matches.every(match => match.status === 'completed')) nextText = '小组赛全部结束，等待生成淘汰赛';
  else if (currentMatches.length) nextText = '本轮比赛全部结束，等待下一轮';
  return `<section class="next-match"><p>下一场</p><strong>${esc(nextText)}</strong></section>
    <section class="display-grid">${tournament.groups.map(standingsTable).join('')}</section>
    <section class="display-results"><h2>本轮赛果</h2><ul>${results.map(matchLine).join('') || '<li><span>比赛即将开始</span></li>'}</ul></section>`;
}
function bracketTeamRow(match, side) {
  const label = match ? (side === 'a' ? match.teamALabel : match.teamBLabel) : '待定';
  const score = match?.status === 'completed' ? (side === 'a' ? match.scoreA : match.scoreB) : '';
  const winner = match?.status === 'completed' && match.winnerId === (side === 'a' ? match.teamAId : match.teamBId);
  return `<div class="bracket-team ${winner ? 'is-winner' : ''}"><span>${esc(label || '待定')}</span><strong>${score !== '' ? esc(score) : '–'}</strong></div>`;
}
function bracketCard(match, placeholder) {
  if (!match) return `<article class="bracket-card is-placeholder"><div class="bracket-team"><span>待定</span><strong>–</strong></div><div class="bracket-team"><span>待定</span><strong>–</strong></div>${placeholder ? `<small>${esc(placeholder)}</small>` : ''}</article>`;
  return `<article class="bracket-card ${match.status === 'completed' ? 'is-completed' : ''}"><div class="bracket-card-meta"><span>${esc(matchLabel(match))}</span>${match.scoreA !== null && match.scoreB !== null ? `<em>${match.scoreA} : ${match.scoreB}</em>` : '<em>待进行</em>'}</div>${bracketTeamRow(match, 'a')}${bracketTeamRow(match, 'b')}</article>`;
}
function knockoutBracket(tournament) {
  const matches = tournament.knockoutMatches || [];
  const totalRounds = Math.max(1, Number(tournament.totalKnockoutRounds) || 0, ...matches.map(match => Number(match.round) || 1));
  const currentRound = Number(tournament.currentKnockoutRound) || 1;
  const columns = [];
  for (let round = 1; round <= totalRounds; round += 1) {
    const expected = round === totalRounds ? 1 : 2 ** (totalRounds - round);
    const roundMatches = matches.filter(match => Number(match.round) === round && match.placement !== 'third_place');
    const cards = Array.from({ length: expected }, (_, index) => bracketCard(roundMatches[index] || null)).join('');
    const third = round === totalRounds ? matches.find(match => match.placement === 'third_place') : null;
    const thirdCard = third ? `<div class="bracket-third"><h3>三四名决赛</h3>${bracketCard(third)}</div>` : '';
    columns.push(`<section class="bracket-round ${round === currentRound ? 'is-current' : ''}"><h2>${esc(roundLabel(round, totalRounds))}</h2>${cards}${thirdCard}</section>`);
  }
  const finalMatch = matches.find(match => match.placement === 'final') || matches.find(match => Number(match.round) === totalRounds);
  const champion = finalMatch?.status === 'completed' && finalMatch.winnerLabel ? finalMatch.winnerLabel : '待定';
  return `<section class="display-bracket"><div class="bracket-champion"><span>冠军</span><strong>${esc(champion)}</strong></div><div class="bracket-columns">${columns.join('')}</div></section>`;
}
function render(data) {
  latestData = data;
  const tournament = data.tournament;
  if (!tournament) {
    root.innerHTML = `<section class="display-empty"><p>⚽ Agentic Football</p><h1>${esc(data.event?.name || '现场大屏')}</h1><span>比赛名单与赛程将在现场确认后公布</span></section>`;
    return;
  }
  const bracketAvailable = tournament.status === 'knockout' || Boolean(tournament.knockoutMatches?.length);
  const activeView = selectedView === 'overview' ? 'overview' : selectedView === 'bracket' && bracketAvailable ? 'bracket' : bracketAvailable ? 'bracket' : 'overview';
  root.innerHTML = `${header(data, tournament, activeView, bracketAvailable)}${activeView === 'bracket' ? knockoutBracket(tournament) : overview(tournament)}`;
}
root.addEventListener('click', event => {
  const button = event.target.closest('[data-display-view]');
  if (!button || button.disabled || !latestData) return;
  selectedView = button.dataset.displayView;
  render(latestData);
});
async function refresh() {
  try {
    const response = await fetch(`${basePath}/api/display`, { cache: 'no-store' });
    if (!response.ok) throw new Error('display unavailable');
    render(await response.json());
  } catch {
    root.innerHTML = `<section class="display-empty"><p>⚽ Agentic Football</p><h1>正在连接现场数据</h1><span>请稍后重试</span></section>`;
  }
}
refresh();
window.setInterval(refresh, 5_000);
