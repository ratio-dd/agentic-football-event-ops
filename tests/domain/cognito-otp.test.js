import test from 'node:test';
import assert from 'node:assert/strict';
import { createCognitoOtp } from '../../src/auth/cognito-otp.js';

const email = 'person@example.test';
const awsError = name => Object.assign(new Error('internal provider detail must not reach the browser'), { name });
const identity = (overrides = {}) => ({ UserAttributes: Object.entries({ sub: 'verified-sub', email, email_verified: 'true', ...overrides }).map(([Name, Value]) => ({ Name, Value })) });
const tokens = { AuthenticationResult: { AccessToken: 'server-access-token', IdToken: 'server-id-token', RefreshToken: 'server-refresh-token' } };
function fixture(steps, options = {}) {
  const calls = [];
  const client = { async send(command) {
    calls.push(command);
    const next = steps.shift();
    assert.ok(next, `unexpected ${command.constructor.name}`);
    assert.equal(command.constructor.name, next[0]);
    if (next[1] instanceof Error) throw next[1];
    return typeof next[1] === 'function' ? next[1](command.input) : next[1];
  } };
  return { calls, otp: createCognitoOtp({ region: 'us-east-1', clientId: 'testclient', client, ...options }) };
}
const existing = (session = 'signin-session') => [
  ['SignUpCommand', awsError('UsernameExistsException')],
  ['InitiateAuthCommand', { ChallengeName: 'EMAIL_OTP', Session: session, ChallengeParameters: { USERNAME: 'canonical-username' } }],
];

test('Cognito first registration confirms a single emailed code and obtains verified identity', async () => {
  const f = fixture([
    ['SignUpCommand', { UserConfirmed: false, Session: 'signup-session' }],
    ['ConfirmSignUpCommand', { Session: 'confirmed-session' }],
    ['InitiateAuthCommand', tokens], ['GetUserCommand', identity()],
  ]);
  const challenge = await f.otp.request(' PERSON@EXAMPLE.TEST ');
  assert.deepEqual(Object.keys(challenge).sort(), ['challengeId', 'email', 'retryAfterSeconds']);
  assert.equal(f.calls[0].input.Password, undefined);
  assert.deepEqual(await f.otp.verify(challenge.challengeId, '123456'), { verifiedEmail: email });
  assert.equal(f.calls[1].input.Session, 'signup-session');
  assert.equal(f.calls[2].input.Session, 'confirmed-session');
  assert.equal(f.calls[3].input.AccessToken, 'server-access-token');
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { statusCode: 401 });
});

test('Cognito returning user must pass EMAIL_OTP and a verified matching GetUser email', async () => {
  const f = fixture([...existing(), ['RespondToAuthChallengeCommand', tokens], ['GetUserCommand', identity()]]);
  const challenge = await f.otp.request(email);
  assert.deepEqual(await f.otp.verify(challenge.challengeId, '12345678'), { verifiedEmail: email });
  assert.deepEqual(f.calls[1].input.AuthParameters, { USERNAME: email, PREFERRED_CHALLENGE: 'EMAIL_OTP' });
  assert.deepEqual(f.calls[2].input.ChallengeResponses, { USERNAME: 'canonical-username', EMAIL_OTP_CODE: '12345678' });
});

test('Cognito recovers an unconfirmed registration by resending confirmation', async () => {
  const f = fixture([
    ['SignUpCommand', awsError('UsernameExistsException')], ['InitiateAuthCommand', awsError('UserNotConfirmedException')],
    ['ResendConfirmationCodeCommand', {}], ['ConfirmSignUpCommand', { Session: 'confirmed-after-resend' }],
    ['InitiateAuthCommand', tokens], ['GetUserCommand', identity()],
  ]);
  const challenge = await f.otp.request(email);
  assert.deepEqual(await f.otp.verify(challenge.challengeId, '123456'), { verifiedEmail: email });
  assert.equal(f.calls[3].input.Session, undefined);
});

test('Cognito rejects mismatching and unverified identities even after accepted OTP', async () => {
  for (const attributes of [{ email: 'someone-else@example.test' }, { email: undefined }, { email_verified: 'false' }, { sub: '' }]) {
    const f = fixture([...existing(), ['RespondToAuthChallengeCommand', tokens], ['GetUserCommand', identity(attributes)]]);
    const challenge = await f.otp.request(email);
    await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { statusCode: 401 });
    await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { statusCode: 401 });
  }
});

test('Cognito wrong codes can retry but exhaust attempts; unicode never calls AWS', async () => {
  const f = fixture([...existing(), ['RespondToAuthChallengeCommand', awsError('CodeMismatchException')]], { maxAttempts: 2 });
  const challenge = await f.otp.request(email);
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), /验证码不正确/);
  await assert.rejects(f.otp.verify(challenge.challengeId, '啊啊啊啊啊啊'), /次数过多/);
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), /失效/);
  assert.equal(f.calls.length, 3);
});

test('Cognito resending replaces local challenge and expiry prevents network verification', async () => {
  let time = 0;
  const f = fixture([...existing('first'), ...existing('second')], { now: () => time, cooldownMs: 30, ttlMs: 100 });
  const first = await f.otp.request(email);
  await assert.rejects(f.otp.request(email), { statusCode: 429 });
  time = 31; const second = await f.otp.request(email);
  await assert.rejects(f.otp.verify(first.challengeId, '123456'), /失效/);
  time = 131;
  await assert.rejects(f.otp.verify(second.challengeId, '123456'), /过期/);
  assert.equal(f.calls.length, 4);
});

test('Cognito serializes concurrent sends and verifies to prevent duplicate messages and replay', async () => {
  let releaseSend, releaseVerify;
  const sendGate = new Promise(resolve => { releaseSend = resolve; });
  const verifyGate = new Promise(resolve => { releaseVerify = resolve; });
  const f = fixture([
    ['SignUpCommand', () => sendGate], ['ConfirmSignUpCommand', () => verifyGate],
    ['InitiateAuthCommand', tokens], ['GetUserCommand', identity()],
  ], { cooldownMs: 0 });
  const sending = f.otp.request(email);
  await assert.rejects(f.otp.request(email), { code: 'OTP_IN_PROGRESS' });
  releaseSend({ UserConfirmed: false });
  const challenge = await sending;
  const verifying = f.otp.verify(challenge.challengeId, '123456');
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { code: 'OTP_IN_PROGRESS' });
  await assert.rejects(f.otp.request(email), { code: 'OTP_IN_PROGRESS' });
  releaseVerify({ Session: 'confirmed-session' });
  assert.deepEqual(await verifying, { verifiedEmail: email });
});

test('Cognito delivery/configuration failures stay generic and sending cooldown remains enforced', async () => {
  const f = fixture([['SignUpCommand', awsError('CodeDeliveryFailureException')]]);
  await assert.rejects(f.otp.request(email), { statusCode: 503, code: 'OTP_UNAVAILABLE' });
  await assert.rejects(f.otp.request(email), { statusCode: 429 });
  assert.equal(f.calls.length, 1);
});

test('Cognito consumes a challenge when identity lookup fails after successful verification', async () => {
  const f = fixture([...existing(), ['RespondToAuthChallengeCommand', tokens], ['GetUserCommand', awsError('TimeoutError')]]);
  const challenge = await f.otp.request(email);
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { statusCode: 503 });
  await assert.rejects(f.otp.verify(challenge.challengeId, '123456'), { statusCode: 401 });
});

test('Cognito local allowlist and challenge capacity limit run before sending', async () => {
  const f = fixture([['SignUpCommand', { UserConfirmed: false }]], { allowedEmails: [email], maxChallenges: 1 });
  await assert.rejects(f.otp.request('unapproved@example.test'), { code: 'OTP_TEST_EMAIL_ONLY' });
  assert.equal(f.calls.length, 0);
  await f.otp.request(email);
  const full = fixture([['SignUpCommand', { UserConfirmed: false }]], { maxChallenges: 1 });
  await full.otp.request(email);
  await assert.rejects(full.otp.request('another@example.test'), { code: 'OTP_LIMIT' });
  assert.equal(full.calls.length, 1);
});
