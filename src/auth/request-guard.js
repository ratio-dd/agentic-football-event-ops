import { isIP } from 'node:net';
import { DomainError } from '../domain/errors.js';

// Trust the rightmost address added by our sole Caddy proxy, only when the
// application port is private to its Docker network. Never trust a client prefix.
export function clientAddress(request, trustProxy) {
  const forwarded = request.headers['x-forwarded-for'];
  const last = typeof forwarded === 'string' ? forwarded.split(',').at(-1).trim() : '';
  return trustProxy && isIP(last) ? last : request.socket.remoteAddress || 'unknown';
}

export function createRequestGuard({ now = Date.now, trustProxy = false, otpPerMinute = 120, otpPerIp = 60, adminPerIp = 10, maxBuckets = 5000 } = {}) {
  const buckets = new Map();
  function take(key, limit, windowMs, time) {
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= time) {
      if (buckets.size >= maxBuckets) {
        for (const [id, entry] of buckets) if (entry.until <= time) buckets.delete(id);
      }
      while (buckets.size >= maxBuckets) {
        if (buckets.has(key)) buckets.delete(key);
        else buckets.delete(buckets.keys().next().value);
      }
      bucket = { count: 0, until: time + windowMs }; buckets.set(key, bucket);
    } else {
      buckets.delete(key); buckets.set(key, bucket);
    }
    if (bucket.count >= limit) throw new DomainError('请求较多，请稍后重试', 429, 'RATE_LIMIT');
    bucket.count++;
  }
  return (request, pathname) => {
    if (request.method !== 'POST') return;
    const ip = clientAddress(request, trustProxy), time = now();
    if (pathname === '/api/auth/otp/request' || pathname === '/api/auth/email') {
      take(`send:${ip}`, otpPerIp, 10 * 60_000, time);
      take('send:global', otpPerMinute, 60_000, time);
    } else if (pathname === '/api/auth/otp/verify') {
      take(`verify:${ip}`, 120, 60_000, time);
    } else if (pathname === '/api/auth/login') {
      take(`admin:${ip}`, adminPerIp, 15 * 60_000, time);
    }
  };
}
