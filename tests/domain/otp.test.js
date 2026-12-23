import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoOtp } from '../../src/auth/otp.js';

test('V01 demo OTP binds identity to challenge, enforces cooldown and invalidates old codes', async () => {
  let time = 1000; const otp = createDemoOtp({ now: () => time, cooldownMs: 30, ttlMs: 200 });
  const first = await otp.request(' A@Example.Test ');
  await assert.rejects(otp.request('a@example.test'), { statusCode: 429 });
  time += 31; const second = await otp.request('a@example.test');
  await assert.rejects(otp.verify(first.challengeId, first.demoCode), /失效/);
  assert.deepEqual(await otp.verify(second.challengeId, second.demoCode), { verifiedEmail: 'a@example.test' });
  await assert.rejects(otp.verify(second.challengeId, second.demoCode), /失效/);
});
test('V01 expired and repeatedly incorrect codes cannot verify; unicode input is rejected normally', async () => {
  let time = 0; const otp = createDemoOtp({ now: () => time, cooldownMs: 0, ttlMs: 100, maxAttempts: 2 });
  const first = await otp.request('a@example.test'); time = 100;
  await assert.rejects(otp.verify(first.challengeId, first.demoCode), /过期/);
  const second = await otp.request('b@example.test');
  await assert.rejects(otp.verify(second.challengeId, '啊啊啊啊啊啊'), { statusCode: 401 });
  await assert.rejects(otp.verify(second.challengeId, '000000'), /次数过多/);
  await assert.rejects(otp.verify(second.challengeId, second.demoCode), /失效/);
});
