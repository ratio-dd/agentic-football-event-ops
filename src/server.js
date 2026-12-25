import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db/sqlite.js';
import { DEFAULT_EVENT_ID } from './db/seed.js';
import { DomainError, PayloadTooLargeError } from './domain/errors.js';
import { createSessionStore } from './auth/session.js';
import { createDemoOtp } from './auth/otp.js';
import { createCognitoOtp } from './auth/cognito-otp.js';
import { createRequestGuard } from './auth/request-guard.js';
import { readConfig } from './config.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { participantRoutes } from './routes/participant.js';
import { displayRoutes } from './routes/display.js';
import { getEventConfig, resolveCopy, themeCss } from './config/event-config.js';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.csv': 'text/csv; charset=utf-8' };
const staticFiles = new Set(['index.html', 'admin.html', 'display.html', 'styles.css', 'app.js', 'admin.js', 'display.js', 'shared.js', 'favicon.svg', 'resource-template.csv']);
const maxJsonBodyBytes = 64 * 1024;
async function readJson(request) {
  if (!(request.headers['content-type'] || '').startsWith('application/json')) throw new DomainError('请使用 JSON 请求', 415);
  if (Number(request.headers['content-length']) > maxJsonBodyBytes) { request.resume(); throw new PayloadTooLargeError('文件过大，请拆分为较小的 CSV 文件'); }
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxJsonBodyBytes) throw new PayloadTooLargeError('文件过大，请拆分为较小的 CSV 文件');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new DomainError('请求格式不正确'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new DomainError('请求格式不正确');
  return body;
}
function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(status === 204 ? '' : JSON.stringify(data));
}
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function renderHtmlTemplate(content, config) {
  const data = {
    brand: config.brand, labels: config.labels, theme: config.theme, features: config.features, competition: config.competition,
    copy: Object.fromEntries(Object.entries(config.copy).map(([key, value]) => [key, resolveCopy(value, config)])),
  };
  return content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, path) => {
    let value = data;
    for (const part of path.split('.')) value = value && typeof value === 'object' ? value[part] : undefined;
    return value === undefined || value === null || typeof value === 'object' ? match : escapeHtml(value);
  });
}
export function createApp({ db = openDatabase(), otp, emailEntry = false, basePath = '', sessions = createSessionStore({ secure: process.env.COOKIE_SECURE === 'true', path: basePath || '/' }), adminPassword = process.env.ADMIN_PASSWORD, eventId = DEFAULT_EVENT_ID, publicOrigin, requestGuard } = {}) {
  if (!otp && !emailEntry) throw new Error('必须显式配置参与者入口；本地测试演示请使用 npm run demo。');
  const authMode = emailEntry ? 'email' : otp.mode;
  if (authMode === 'demo' && process.env.NODE_ENV === 'production') throw new Error('生产环境不能启用测试 OTP');
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
      if (request.method === 'GET' && ['/health', '/healthz'].includes(url.pathname)) {
        db.prepare('SELECT 1').get();
        return sendJson(response, 200, { ok: true });
      }
      if (publicOrigin && url.host !== new URL(publicOrigin).host) throw new DomainError('网站地址不正确', 403);
      if (authMode === 'demo' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new DomainError('本地演示仅支持本机访问', 403);
      if (request.method === 'POST' && ((request.headers.origin && new URL(request.headers.origin).host !== url.host) || request.headers['sec-fetch-site'] === 'cross-site')) throw new DomainError('不允许跨站提交', 403);
      if (publicOrigin && request.method === 'POST' && request.headers.origin && request.headers.origin !== publicOrigin) throw new DomainError('不允许跨站提交', 403);
      let pathname = url.pathname;
      if (request.method === 'GET' && (pathname === '/admin' || pathname === `${basePath}/admin` || (basePath && ['/', '/staff', `${basePath}/`].includes(pathname)))) {
        response.writeHead(302, { Location: pathname.endsWith('/admin') || pathname === '/staff' ? `${basePath}/staff` : basePath, 'Cache-Control': 'no-store' }); response.end(); return;
      }
      if (basePath) {
        if (pathname === basePath) pathname = '/';
        else if (pathname.startsWith(basePath + '/')) pathname = pathname.slice(basePath.length);
        else return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: '页面或接口不存在' } });
      }
      requestGuard?.(request, pathname);
      if (request.method === 'GET' && pathname === '/theme.css') {
        const content = themeCss(getEventConfig(db, eventId));
        response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(content); return;
      }
      if (pathname.startsWith('/api/')) {
        const context = { db, eventId, otp, emailEntry, authMode, sessions, adminPassword, request, response, method: request.method, pathname, body: request.method === 'POST' ? await readJson(request) : {} };
        for (const route of [authRoutes, adminRoutes, participantRoutes, displayRoutes]) {
          const result = await route(context);
          if (result) return sendJson(response, result.status, result.data);
        }
      } else if (request.method === 'GET') {
        let filename = ({ '/': 'index.html', '/staff': 'admin.html', '/display': 'display.html' })[pathname] || pathname.slice(1);
        if (authMode === 'demo' && ['/demo/workshop', '/demo/player-portal', '/demo/tutorial'].includes(pathname)) filename = 'demo-destination.html';
        const config = getEventConfig(db, eventId);
        if (!config.features.display && filename === 'display.html') return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: '公开大屏未启用' } });
        if (staticFiles.has(filename) || (authMode === 'demo' && filename === 'demo-destination.html')) {
          let content = await readFile(join(publicDirectory, filename));
          if (filename.endsWith('.html')) content = Buffer.from(renderHtmlTemplate(content.toString(), config).replace('<head>', `<head><meta name="app-base-path" content="${basePath}">`).replace(/(href|src)="(\/[^"]*)"/g, (_, attribute, path) => `${attribute}="${basePath}${path}"`));
          response.writeHead(200, { 'Content-Type': contentTypes[extname(filename)], 'Cache-Control': 'no-store' });
          response.end(content); return;
        }
      }
      sendJson(response, 404, { error: { code: 'NOT_FOUND', message: '页面或接口不存在' } });
    } catch (error) {
      if (error instanceof DomainError) return sendJson(response, error.statusCode, { error: { code: error.code, message: error.message } });
      console.error(error.name, error.code || 'INTERNAL_ERROR');
      sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: '暂时无法完成操作，请重试' } });
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = readConfig();
  let otp;
  if (config.authMode === 'cognito') {
    otp = createCognitoOtp({
      region: process.env.AWS_REGION, clientId: process.env.COGNITO_CLIENT_ID,
      allowedEmails: process.env.OTP_ALLOWED_EMAILS?.split(',').map(value => value.trim()).filter(Boolean),
    });
  } else if (config.authMode === 'demo' && process.env.NODE_ENV === 'test') {
    otp = createDemoOtp({ cooldownMs: 1000 });
  } else if (config.authMode !== 'email') { throw new Error('测试 OTP 只能通过本地演示或测试启动'); }
  const db = openDatabase(), server = createApp({ db, otp, emailEntry: config.authMode === 'email', basePath: config.basePath, publicOrigin: config.publicOrigin, requestGuard: createRequestGuard(config) });
  server.listen(config.port, config.host, () => console.log(`服务监听 ${config.host}:${config.port}，参与者入口模式：${config.authMode}`));
  function shutdown() { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); }
  process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
}
