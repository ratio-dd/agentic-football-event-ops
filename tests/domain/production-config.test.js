import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../../src/config.js';
import { createRequestGuard, clientAddress } from '../../src/auth/request-guard.js';

const valid = { NODE_ENV: 'production', AUTH_MODE: 'email', ADMIN_PASSWORD: 'a-long-random-password-for-unit-test', PUBLIC_ORIGIN: 'https://afc.awscommunity.cn', COOKIE_SECURE: 'true', DATABASE_PATH: '/data/minimal.db' };
test('Production startup requires explicit mode, HTTPS, configured staff password and independent database', () => {
  assert.equal(readConfig(valid).authMode, 'email');
  assert.equal(readConfig({ ...valid, ADMIN_PASSWORD: 'demo-staff' }).authMode, 'email');
  assert.throws(() => readConfig({ ...valid, ADMIN_PASSWORD: 'replace-with-password' }));
  assert.equal(readConfig({ ...valid, AUTH_MODE: 'cognito' }).authMode, 'cognito');
  for (const override of [{ AUTH_MODE: 'demo' }, { AUTH_MODE: undefined }, { COOKIE_SECURE: 'false' }, { PUBLIC_ORIGIN: 'http://afc.awscommunity.cn' }, { PUBLIC_ORIGIN: 'https://afc.awscommunity.cn/path' }, { ADMIN_PASSWORD: 'short' }, { DATABASE_PATH: '/data/event.db' }, { DATABASE_PATH: 'local.db' }, { OTP_REQUESTS_PER_MINUTE: '0' }]) {
    assert.throws(() => readConfig({ ...valid, ...override }), JSON.stringify(override));
  }
  assert.equal(readConfig({ ADMIN_PASSWORD: 'local', OTP_MODE: 'cognito' }).authMode, 'cognito');
});
test('Proxy address cannot be rotated with an untrusted X-Forwarded-For prefix', () => {
  const request = { method: 'POST', socket: { remoteAddress: '172.20.0.2' }, headers: { 'x-forwarded-for': '192.0.2.1, 198.51.100.5' } };
  assert.equal(clientAddress(request, false), '172.20.0.2');
  assert.equal(clientAddress(request, true), '198.51.100.5');
  const guard = createRequestGuard({ trustProxy: true, otpPerIp: 1 });
  guard(request, '/api/auth/email'); request.headers['x-forwarded-for'] = '192.0.2.99, 198.51.100.5';
  assert.throws(() => guard(request, '/api/auth/email'), { statusCode: 429 });
});
test('Full rate-limit bucket table evicts the oldest key instead of rejecting every new key', () => {
  let time = 0; const guard = createRequestGuard({ now: () => time, otpPerIp: 1, otpPerMinute: 100, adminPerIp: 1, maxBuckets: 2 });
  const request = ip => ({ method: 'POST', headers: {}, socket: { remoteAddress: ip } });
  guard(request('a'), '/api/auth/login');
  guard(request('b'), '/api/auth/login');
  guard(request('c'), '/api/auth/login');
  assert.throws(() => guard(request('c'), '/api/auth/login'), { code: 'RATE_LIMIT' });
  assert.doesNotThrow(() => guard(request('a'), '/api/auth/login'));
});

test('Global rate limit spans IPs and expires without blocking health or resource reads', () => {
  let time = 0; const guard = createRequestGuard({ now: () => time, otpPerMinute: 1 });
  const request = ip => ({ method: 'POST', headers: {}, socket: { remoteAddress: ip } });
  guard(request('a'), '/api/auth/email');
  assert.throws(() => guard(request('b'), '/api/auth/email'), { code: 'RATE_LIMIT' });
  guard(request('b'), '/api/me/resource'); time = 60_001; guard(request('b'), '/api/auth/email');
});
