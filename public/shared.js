export const $ = selector => document.querySelector(selector);
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const appPath = path => (document.querySelector('meta[name=app-base-path]')?.content || '') + path;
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
  const code = (label, value) => `<p class="code-label">${label}</p><div class="code-box"><code>${escapeHtml(value)}</code><button class="button copy" type="button" data-copy="${escapeHtml(value)}" aria-label="复制 ${label}">复制</button></div><p class="copy-message message" role="status"></p>`;
  const link = (label, url) => `<a class="button primary" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label} ↗<span class="sr-only">（新标签页打开）</span></a>`;
  const tutorial = tutorialUrl ? `<article class="tutorial-card"><h2>补充教程</h2><p class="hint">Workshop 遇到困难？跟着教程继续操作。</p><a id="tutorial" class="button quiet" href="${escapeHtml(tutorialUrl)}" target="_blank" rel="noopener noreferrer">查看补充教程 ↗<span class="sr-only">（新标签页打开）</span></a></article>` : '';
  return `<article class="resource-card"><h2>Workshop</h2><p class="hint">创建并部署你的 5 个 agents。</p>${resource.workshopCode ? code('Event Code', resource.workshopCode) : ''}${link('进入 Workshop', resource.workshopUrl)}<p class="under-button">进入后，按 Workshop 页面提示登录。</p></article>${tutorial}<article class="resource-card"><h2>Player Portal</h2><p class="hint">配置球员，完成一场人机对战。</p>${code('Team Code', resource.gamePortalCode)}${link('打开 Player Portal', resource.gamePortalUrl)}<p class="under-button">进入后手动粘贴 Team Code。</p></article>`;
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
  document.querySelectorAll('.event-name').forEach(node => { node.textContent = config.event.name; });
  document.querySelectorAll('.demo-banner').forEach(node => { node.hidden = config.authMode !== 'demo'; });
  return config;
}
