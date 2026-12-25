import { escapeHtml, resolveCopyText as resolveSharedCopy } from './copy-utils.js';
export { escapeHtml };
export const $ = selector => document.querySelector(selector);
export const appPath = path => (document.querySelector('meta[name=app-base-path]')?.content || '') + path;
let runtimeConfig = null;
export function setRuntimeConfig(config) { runtimeConfig = config; }
export function runtimeEventConfig() { return runtimeConfig; }
export function resolveCopyText(text, config = runtimeConfig, vars = {}) {
  return resolveSharedCopy(text, config, vars);
}
export function copyText(key, vars = {}) {
  const config = runtimeConfig;
  return config ? resolveCopyText(config.copy[key] || '', config, vars) : '';
}
export async function api(path, data) {
  let response;
  try { response = await fetch(appPath(path), { method: data === undefined ? 'GET' : 'POST', headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(12_000) }); }
  catch { throw new Error(copyText('uiNetworkError') || 'Network error'); }
  let result = null;
  if (response.status !== 204) {
    const text = await response.text();
    if (text) { try { result = JSON.parse(text); } catch { result = null; } }
  }
  if (!response.ok) { const error = new Error(result?.error?.message || copyText('uiOperationFailed') || 'Request failed'); error.status = response.status; error.code = result?.error?.code; throw error; }
  if (response.status !== 204 && result === null) throw new Error(copyText('uiOperationFailed') || 'Request failed');
  return result;
}
export function message(element, text = '', error = false) { element.textContent = text; element.classList.toggle('error', error); }
export function resourceCards(resource, tutorialUrl = '') {
  const config = runtimeConfig;
  const labels = config.labels;
  const code = (label, value) => `<p class="code-label">${escapeHtml(label)}</p><div class="code-box"><code>${escapeHtml(value)}</code><button class="button copy" type="button" data-copy="${escapeHtml(value)}" aria-label="${escapeHtml(copyText('uiCopy'))} ${escapeHtml(label)}">${escapeHtml(copyText('uiCopy'))}</button></div><p class="copy-message message" role="status"></p>`;
  const link = (label, url) => `<a class="button primary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗<span class="sr-only">${escapeHtml(copyText('uiNewTab'))}</span></a>`;
  const tutorial = tutorialUrl && config.features.tutorial ? `<article class="tutorial-card"><h2>${escapeHtml(labels.tutorial)}</h2><p class="hint">${escapeHtml(copyText('tutorialHint'))}</p><a id="tutorial" class="button quiet" href="${escapeHtml(tutorialUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(copyText('viewTutorial'))} ↗<span class="sr-only">${escapeHtml(copyText('uiNewTab'))}</span></a></article>` : '';
  return `<article class="resource-card"><h2>${escapeHtml(labels.workshop)}</h2><p class="hint">${escapeHtml(copyText('workshopHint'))}</p>${resource.workshopCode ? code(labels.eventCode, resource.workshopCode) : ''}${link(copyText('enterWorkshop'), resource.workshopUrl)}<p class="under-button">${escapeHtml(copyText('workshopAfterOpen'))}</p></article>${tutorial}<article class="resource-card"><h2>${escapeHtml(labels.portal)}</h2><p class="hint">${escapeHtml(copyText('portalHint'))}</p>${code(labels.teamCode, resource.gamePortalCode)}${link(copyText('openPortal'), resource.gamePortalUrl)}<p class="under-button">${escapeHtml(copyText('portalAfterOpen'))}</p></article>`;
}
export function installCopy() {
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-copy]'); if (!button) return;
    const feedback = button.closest('.code-box').nextElementSibling;
    try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = copyText('uiCopied'); message(feedback); setTimeout(() => { button.textContent = copyText('uiCopy'); }, 2000); }
    catch { message(feedback, copyText('uiCopyFailed'), true); }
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
