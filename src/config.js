import { isAbsolute } from 'node:path';

export function readConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const authMode = env.AUTH_MODE || env.OTP_MODE;
  if (!['email', 'cognito', 'demo'].includes(authMode)) throw new Error('请配置 AUTH_MODE=email 或 cognito；测试演示请运行 npm run demo');
  function positive(name, fallback) {
    const value = env[name] === undefined ? fallback : Number(env[name]);
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} 必须是正整数`);
    return value;
  }
  const basePath = env.APP_BASE_PATH || '';
  if (basePath && !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(basePath)) throw new Error('APP_BASE_PATH 必须是有效路径，例如 /2026-autumn-events');
  let publicOrigin;
  if (env.PUBLIC_ORIGIN) {
    const url = new URL(env.PUBLIC_ORIGIN);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('PUBLIC_ORIGIN 必须是网站的完整源地址');
    publicOrigin = url.origin;
  }
  if (!env.ADMIN_PASSWORD) throw new Error('请配置工作人员后台密码 ADMIN_PASSWORD');
  if (production) {
    if (authMode === 'demo') throw new Error('生产环境不允许测试验证码');
    if (!publicOrigin?.startsWith('https://') || env.COOKIE_SECURE !== 'true') throw new Error('生产环境必须配置 HTTPS PUBLIC_ORIGIN 和 COOKIE_SECURE=true');
    if (env.ADMIN_PASSWORD.length < 8 || /replace|change.?me/i.test(env.ADMIN_PASSWORD)) throw new Error('生产后台密码须至少 8 个字符，且不能使用未替换的配置占位值');
    if (!env.DATABASE_PATH || !isAbsolute(env.DATABASE_PATH) || env.DATABASE_PATH.endsWith('/event.db')) throw new Error('生产环境须显式指定独立数据库绝对路径，不能使用旧 event.db');
  }
  const port = positive('PORT', 3000);
  if (port > 65535) throw new Error('PORT 超出有效范围');
  return {
    production, authMode, publicOrigin, basePath, port, host: env.HOST || '127.0.0.1',
    trustProxy: env.TRUST_PROXY === 'true',
    otpPerMinute: positive('OTP_REQUESTS_PER_MINUTE', 120),
    otpPerIp: positive('OTP_REQUESTS_PER_IP_10_MINUTES', 60),
    adminPerIp: positive('ADMIN_LOGINS_PER_IP_15_MINUTES', 10),
  };
}
