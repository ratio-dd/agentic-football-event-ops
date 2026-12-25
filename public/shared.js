export const $ = selector => document.querySelector(selector);
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const appPath = path => (document.querySelector('meta[name=app-base-path]')?.content || '') + path;
let runtimeConfig = null;
export function setRuntimeConfig(config) { runtimeConfig = config; }
export function runtimeEventConfig() { return runtimeConfig; }
export function resolveCopyText(text, config = runtimeConfig) {
  if (typeof text !== 'string' || !config) return '';
  const tokens = {
    workshop: config.labels.workshop, portal: config.labels.portal, teamCode: config.labels.teamCode,
    eventCode: config.labels.eventCode, tutorial: config.labels.tutorial, resource: config.labels.resource,
    team: config.labels.team, staff: config.labels.staff, brand: config.brand.name,
  };
  return text.replace(/\{(\w+)\}/g, (match, key) => tokens[key] ?? match);
}
export function copyText(key, config = runtimeConfig) {
  return config ? resolveCopyText(config.copy[key] || '', config) : '';
}
export async function api(path, data) {
  let response;
  try { response = await fetch(appPath(path), { method: data === undefined ? 'GET' : 'POST', headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(12_000) }); }
  catch { throw new Error('连接中断或响应超时，请重试'); }
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) { const error = new Error(result?.error?.message || '操作失败，请重试'); error.status = response.status; error.code = result?.error?.code; throw error; }
  return result;
}
export function message(element, text = '', error = false) { element.textContent = text; element.classList.toggle('error', error); }
export function resourceCards(resource, tutorialUrl = '') {
  const config = runtimeConfig;
  const labels = config.labels;
  const code = (label, value) => `<p class="code-label">${escapeHtml(label)}</p><div class="code-box"><code>${escapeHtml(value)}</code><button class="button copy" type="button" data-copy="${escapeHtml(value)}" aria-label="复制 ${escapeHtml(label)}">复制</button></div><p class="copy-message message" role="status"></p>`;
  const link = (label, url) => `<a class="button primary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗<span class="sr-only">（新标签页打开）</span></a>`;
  const tutorial = tutorialUrl && config.features.tutorial ? `<article class="tutorial-card"><h2>${escapeHtml(labels.tutorial)}</h2><p class="hint">${escapeHtml(copyText('tutorialHint'))}</p><a id="tutorial" class="button quiet" href="${escapeHtml(tutorialUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(copyText('viewTutorial'))} ↗<span class="sr-only">（新标签页打开）</span></a></article>` : '';
  return `<article class="resource-card"><h2>${escapeHtml(labels.workshop)}</h2><p class="hint">${escapeHtml(copyText('workshopHint'))}</p>${resource.workshopCode ? code(labels.eventCode, resource.workshopCode) : ''}${link(copyText('enterWorkshop'), resource.workshopUrl)}<p class="under-button">${escapeHtml(copyText('workshopAfterOpen'))}</p></article>${tutorial}<article class="resource-card"><h2>${escapeHtml(labels.portal)}</h2><p class="hint">${escapeHtml(copyText('portalHint'))}</p>${code(labels.teamCode, resource.gamePortalCode)}${link(copyText('openPortal'), resource.gamePortalUrl)}<p class="under-button">${escapeHtml(copyText('portalAfterOpen'))}</p></article>`;
}
export function installCopy() {
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-copy]'); if (!button) return;
    const feedback = button.closest('.code-box').nextElementSibling;
    try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = '已复制'; message(feedback); setTimeout(() => { button.textContent = '复制'; }, 2000); }
    catch { message(feedback, '未能复制，请选中后手动复制', true); }
  });
}
export async function loadConfig() {
  const config = await api('/api/config');
  setRuntimeConfig(config.config);
  document.querySelectorAll('.event-name').forEach(node => { node.textContent = config.config.brand.name; });
  document.querySelectorAll('.event-label').forEach(node => { node.textContent = config.config.brand.label; });
  document.querySelectorAll('.demo-banner').forEach(node => { node.hidden = config.authMode !== 'demo'; });
  const themeColor = document.querySelector('meta[name=theme-color]');
  if (themeColor) themeColor.setAttribute('content', config.config.theme.primary);
  return config;
}
