import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { normalizeEmail } from '../domain/participant.js';
import { AuthenticationError, DomainError } from '../domain/errors.js';

// This provider proves the local flow only. It never sends email.
export function createDemoOtp({ now = Date.now, cooldownMs = 30_000, ttlMs = 300_000, maxAttempts = 5 } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('生产环境不能启用测试 OTP');
  const challenges = new Map(), lastSent = new Map();
  return {
    mode: 'demo',
    async request(rawEmail) {
      const email = normalizeEmail(rawEmail), time = now();
      for (const [id, entry] of challenges) if (entry.expiresAt <= time) challenges.delete(id);
      for (const [key, sent] of lastSent) if (time - sent >= cooldownMs) lastSent.delete(key);
      if (lastSent.has(email)) throw new DomainError('请稍后重新发送验证码', 429, 'OTP_COOLDOWN');
      if (challenges.size >= 1000) throw new DomainError('请求较多，请稍后重试', 429, 'OTP_LIMIT');
      for (const [id, entry] of challenges) if (entry.email === email) challenges.delete(id);
      const challengeId = randomUUID(), code = String(randomInt(100000, 1000000));
      challenges.set(challengeId, { email, code, expiresAt: time + ttlMs, attempts: 0 });
      lastSent.set(email, time);
      return { challengeId, email, retryAfterSeconds: Math.ceil(cooldownMs / 1000), demoCode: code };
    },
    async verify(challengeId, code) {
      const challenge = challenges.get(challengeId);
      if (!challenge || challenge.expiresAt <= now()) {
        challenges.delete(challengeId); throw new AuthenticationError('验证码已过期或失效，请重新发送');
      }
      const supplied = typeof code === 'string' ? Buffer.from(code) : Buffer.alloc(0);
      const expected = Buffer.from(challenge.code);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        challenge.attempts++;
        if (challenge.attempts >= maxAttempts) challenges.delete(challengeId);
        throw new AuthenticationError(challenge.attempts >= maxAttempts ? '尝试次数过多，请重新发送验证码' : '验证码不正确，请重试');
      }
      challenges.delete(challengeId);
      return { verifiedEmail: challenge.email };
    },
  };
}
