import { setRuntimeConfig, runtimeEventConfig, copyText, escapeHtml as esc } from './shared.js';

const root = document.querySelector('#display-app');
const basePath = document.querySelector('meta[name=app-base-path]')?.content || '';

let latestData = null;
let selectedView = null;

function roundLabel(round, totalRounds) {
  const entrants = 2 ** Math.max(1, totalRounds - round + 1);
  if (entrants === 2) return copyText('displayFinal');
  if (entrants === 4) return copyText('uiHalfFinal');
  if (entrants === 8) return copyText('uiQuarterFinal');
  if (entrants === 16) return copyText('uiRoundOf16');
  return copyText('uiRoundOfN', { count: entrants / 2 });
}
function matchLabel(match) {
  if (match.stage === 'group') return copyText('uiGroupRoundMatch', { group: match.groupId, round: match.round });
  if (match.placement === 'final') return copyText('displayFinal');
  if (match.placement === 'third_place') return copyText('displayThirdPlace');
  return roundLabel(match.round, latestData?.tournament?.totalKnockoutRounds || match.round);
}
function standingsTable(group) {
  const title = copyText('displayGroupStandings', { group: group.id });
  const teamLabel = runtimeEventConfig().labels.team;
  return `<section class="display-group"><h2>${esc(title)}</h2><table><thead><tr><th>${esc(teamLabel)}</th><th>${esc(copyText('uiColPlayed'))}</th><th>${esc(copyText('uiColWon'))}</th><th>${esc(copyText('uiColDrawn'))}</th><th>${esc(copyText('uiColLost'))}</th><th>${esc(copyText('uiColDiff'))}</th><th>${esc(copyText('uiColPoints'))}</th></tr></thead><tbody>${group.standings.map(row => `<tr><td>${esc(row.label)}</td><td>${row.played}</td><td>${row.won}</td><td>${row.drawn}</td><td>${row.lost}</td><td>${row.goalDifference > 0 ? '+' : ''}${row.goalDifference}</td><td><strong>${row.points}</strong></td></tr>`).join('')}</tbody></table></section>`;
}
function matchLine(match) {
  const score = match.status === 'completed' ? `${match.scoreA} : ${match.scoreB}` : 'vs';
  return `<li><span>${esc(match.teamALabel)} <strong>${score}</strong> ${esc(match.teamBLabel)}</span><small>${esc(matchLabel(match))} · ${esc(match.status === 'completed' ? copyText('uiFinished') : copyText('uiPending'))}</small></li>`;
}
function viewSwitch(available, activeView) {
  const labels = runtimeEventConfig().labels;
  return `<nav class="display-view-switch" aria-label="${esc(copyText('uiDisplayViewLabel'))}"><button type="button" data-display-view="overview" aria-pressed="${activeView === 'overview'}">${esc(labels.displayOverview)}</button><button type="button" data-display-view="bracket" aria-pressed="${activeView === 'bracket'}" ${available ? '' : 'disabled'}>${esc(labels.displayBracket)}</button></nav>`;
}
function header(data, tournament, activeView, bracketAvailable) {
  const config = runtimeEventConfig();
  const title = activeView === 'bracket' ? config.labels.displayBracketTitle : tournament.status === 'knockout' ? copyText('displayKnockout') : copyText('displayGroupRoundTitle').replace('{round}', tournament.currentGroupRound).replace('{total}', tournament.totalGroupRounds);
  return `<header class="display-header"><div><p>${esc(data.event?.name || config.brand.name)}</p><h1>${esc(title)}</h1></div><div class="display-header-actions"><span>${esc(copyText('displayTagline'))}</span>${viewSwitch(bracketAvailable, activeView)}</div></header>`;
}
function overview(tournament) {
  const currentRound = tournament.status === 'knockout' ? tournament.currentKnockoutRound : tournament.currentGroupRound;
  const currentMatches = tournament.status === 'knockout'
    ? tournament.knockoutMatches.filter(match => match.round === currentRound)
    : tournament.matches.filter(match => match.stage === 'group' && match.round === currentRound);
  const next = currentMatches.find(match => match.status !== 'completed');
  const results = currentMatches.filter(match => match.status === 'completed');
  const allMatches = [...tournament.matches, ...tournament.knockoutMatches];
  let nextText = copyText('displayWaitingSchedule');
  if (next) nextText = `${matchLabel(next)} · ${next.teamALabel} vs ${next.teamBLabel}`;
  else if (allMatches.length && allMatches.every(match => match.status === 'completed')) nextText = copyText('displayAllFinished');
  else if (tournament.status === 'group' && tournament.matches.every(match => match.status === 'completed')) nextText = copyText('displayGroupFinished');
  else if (currentMatches.length) nextText = copyText('displayRoundFinished');
  return `<section class="next-match"><p>${esc(copyText('displayNext'))}</p><strong>${esc(nextText)}</strong></section>
    <section class="display-grid">${tournament.groups.map(standingsTable).join('')}</section>
    <section class="display-results"><h2>${esc(copyText('displayRoundResults'))}</h2><ul>${results.map(matchLine).join('') || `<li><span>${esc(copyText('displayStartingSoon'))}</span></li>`}</ul></section>`;
}
function bracketTeamRow(match, side) {
  const label = match ? (side === 'a' ? match.teamALabel : match.teamBLabel) : copyText('displayTbd');
  const score = match?.status === 'completed' ? (side === 'a' ? match.scoreA : match.scoreB) : '';
  const winner = match?.status === 'completed' && match.winnerId === (side === 'a' ? match.teamAId : match.teamBId);
  return `<div class="bracket-team ${winner ? 'is-winner' : ''}"><span>${esc(label || copyText('displayTbd'))}</span><strong>${score !== '' ? esc(score) : '–'}</strong></div>`;
}
function bracketCard(match) {
  if (!match) return `<article class="bracket-card is-placeholder"><div class="bracket-team"><span>${esc(copyText('displayTbd'))}</span><strong>–</strong></div><div class="bracket-team"><span>${esc(copyText('displayTbd'))}</span><strong>–</strong></div></article>`;
  return `<article class="bracket-card ${match.status === 'completed' ? 'is-completed' : ''}"><div class="bracket-card-meta"><span>${esc(matchLabel(match))}</span>${match.scoreA !== null && match.scoreB !== null ? `<em>${match.scoreA} : ${match.scoreB}</em>` : `<em>${esc(match.status === 'completed' ? copyText('uiFinished') : copyText('uiPending'))}</em>`}</div>${bracketTeamRow(match, 'a')}${bracketTeamRow(match, 'b')}</article>`;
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
    const thirdCard = third ? `<div class="bracket-third"><h3>${esc(copyText('displayThirdPlace'))}</h3>${bracketCard(third)}</div>` : '';
    columns.push(`<section class="bracket-round ${round === currentRound ? 'is-current' : ''}"><h2>${esc(roundLabel(round, totalRounds))}</h2>${cards}${thirdCard}</section>`);
  }
  const finalMatch = matches.find(match => match.placement === 'final') || matches.find(match => Number(match.round) === totalRounds);
  const champion = finalMatch?.status === 'completed' && finalMatch.winnerLabel ? finalMatch.winnerLabel : copyText('displayTbd');
  return `<section class="display-bracket"><div class="bracket-champion"><span>${esc(copyText('displayChampion'))}</span><strong>${esc(champion)}</strong></div><div class="bracket-columns">${columns.join('')}</div></section>`;
}
function render(data) {
  if (data.config) setRuntimeConfig(data.config);
  latestData = data;
  const config = runtimeEventConfig();
  const tournament = data.tournament;
  if (!tournament) {
    root.innerHTML = `<section class="display-empty"><p>⚽ ${esc(config.brand.name)}</p><h1>${esc(config.labels.display)}</h1><span>${esc(copyText('displayEmpty'))}</span></section>`;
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
    const config = runtimeEventConfig();
    root.innerHTML = `<section class="display-empty"><p>⚽ ${esc(config?.brand.name || '')}</p><h1>${esc(copyText('displayLoading'))}</h1><span>${esc(copyText('displayRetry'))}</span></section>`;
  }
}
refresh();
window.setInterval(refresh, 5_000);
