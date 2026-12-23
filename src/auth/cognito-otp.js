import { randomUUID } from 'node:crypto';
import {
  CognitoIdentityProviderClient, SignUpCommand, ResendConfirmationCodeCommand,
  ConfirmSignUpCommand, InitiateAuthCommand, RespondToAuthChallengeCommand, GetUserCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { FetchHttpHandler } from '@smithy/fetch-http-handler';
import { normalizeEmail } from '../domain/participant.js';
import { AuthenticationError, DomainError } from '../domain/errors.js';

const unavailable = () => new DomainError('邮件验证暂时不可用，请稍后重新发送验证码', 503, 'OTP_UNAVAILABLE');
const expired = () => new AuthenticationError('验证码已过期或失效，请重新发送');

// Cognito sessions and tokens stay on the server. Only verified GetUser attributes
// can establish the local participant identity; the browser never supplies it.
export function createCognitoOtp({
  region, clientId, client, allowedEmails, now = Date.now,
  cooldownMs = 30_000, ttlMs = 300_000, maxAttempts = 5, maxChallenges = 1000,
} = {}) {
  if (!region || !clientId) throw new Error('请配置 AWS_REGION 和 COGNITO_CLIENT_ID');
  const cognito = client || new CognitoIdentityProviderClient({
    region, maxAttempts: 1, requestHandler: new FetchHttpHandler({ requestTimeout: 15_000 }),
  });
  const permitted = allowedEmails?.length ? new Set(allowedEmails.map(normalizeEmail)) : null;
  const challenges = new Map(), lastSent = new Map(), busyEmails = new Set();

  function failure(error) {
    if (error instanceof DomainError) return error;
    if (['TooManyRequestsException', 'LimitExceededException', 'TooManyFailedAttemptsException'].includes(error.name)) {
      return new DomainError('请求较多，请稍后重新发送验证码', 429, 'OTP_LIMIT');
    }
    return unavailable();
  }

  async function begin(email) {
    try {
      const result = await cognito.send(new SignUpCommand({
        ClientId: clientId, Username: email, UserAttributes: [{ Name: 'email', Value: email }],
      }));
      if (result.UserConfirmed) throw unavailable();
      return { kind: 'signup', session: result.Session };
    } catch (error) {
      if (error.name !== 'UsernameExistsException') throw error;
    }
    try {
      const result = await cognito.send(new InitiateAuthCommand({
        ClientId: clientId, AuthFlow: 'USER_AUTH',
        AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: 'EMAIL_OTP' },
      }));
      if (result.ChallengeName !== 'EMAIL_OTP' || !result.Session) throw unavailable();
      return { kind: 'signin', session: result.Session, username: result.ChallengeParameters?.USERNAME || email };
    } catch (error) {
      if (error.name !== 'UserNotConfirmedException') throw error;
      await cognito.send(new ResendConfirmationCodeCommand({ ClientId: clientId, Username: email }));
      return { kind: 'signup' };
    }
  }

  return {
    mode: 'cognito',
    async request(rawEmail) {
      const email = normalizeEmail(rawEmail), time = now();
      if (permitted && !permitted.has(email)) throw new DomainError('当前本地联调仅开放指定的测试邮箱', 403, 'OTP_TEST_EMAIL_ONLY');
      for (const [id, entry] of challenges) if (entry.expiresAt <= time) challenges.delete(id);
      for (const [key, sent] of lastSent) if (time - sent >= cooldownMs) lastSent.delete(key);
      if (lastSent.has(email)) throw new DomainError('请稍后重新发送验证码', 429, 'OTP_COOLDOWN');
      if (busyEmails.has(email)) throw new DomainError('正在处理，请稍后重试', 409, 'OTP_IN_PROGRESS');
      if (challenges.size + busyEmails.size >= maxChallenges) throw new DomainError('请求较多，请稍后重试', 429, 'OTP_LIMIT');
      busyEmails.add(email);
      // Reserve cooldown before the network request, including ambiguous delivery failures.
      lastSent.set(email, time);
      for (const [id, entry] of challenges) if (entry.email === email) challenges.delete(id);
      try {
        const pending = await begin(email), challengeId = randomUUID();
        challenges.set(challengeId, { ...pending, email, expiresAt: now() + ttlMs, attempts: 0 });
        return { challengeId, email, retryAfterSeconds: Math.ceil(cooldownMs / 1000) };
      } catch (error) { throw failure(error); }
      finally { busyEmails.delete(email); }
    },
    async verify(challengeId, code) {
      const entry = challenges.get(challengeId);
      if (!entry || entry.expiresAt <= now()) { challenges.delete(challengeId); throw expired(); }
      if (busyEmails.has(entry.email)) throw new DomainError('正在验证，请稍后重试', 409, 'OTP_IN_PROGRESS');
      entry.attempts++;
      const mismatch = () => {
        if (entry.attempts >= maxAttempts) challenges.delete(challengeId);
        return new AuthenticationError(entry.attempts >= maxAttempts ? '尝试次数过多，请重新发送验证码' : '验证码不正确，请重试');
      };
      if (typeof code !== 'string' || !/^\d{6,8}$/.test(code)) throw mismatch();
      busyEmails.add(entry.email);
      let accepted = false;
      try {
        let result;
        if (entry.kind === 'signup') {
          const confirmed = await cognito.send(new ConfirmSignUpCommand({
            ClientId: clientId, Username: entry.email, ConfirmationCode: code,
            ...(entry.session ? { Session: entry.session } : {}),
          }));
          accepted = true;
          if (!confirmed.Session) throw unavailable();
          result = await cognito.send(new InitiateAuthCommand({
            ClientId: clientId, AuthFlow: 'USER_AUTH', Session: confirmed.Session,
            AuthParameters: { USERNAME: entry.email, PREFERRED_CHALLENGE: 'EMAIL_OTP' },
          }));
        } else {
          result = await cognito.send(new RespondToAuthChallengeCommand({
            ClientId: clientId, ChallengeName: 'EMAIL_OTP', Session: entry.session,
            ChallengeResponses: { USERNAME: entry.username, EMAIL_OTP_CODE: code },
          }));
          accepted = true;
        }
        const accessToken = result.AuthenticationResult?.AccessToken;
        if (!accessToken) throw unavailable();
        const user = await cognito.send(new GetUserCommand({ AccessToken: accessToken }));
        const attributes = Object.fromEntries((user.UserAttributes || []).map(item => [item.Name, item.Value]));
        if (!attributes.sub || attributes.email_verified !== 'true' || typeof attributes.email !== 'string' || attributes.email.trim().toLowerCase() !== entry.email) throw expired();
        if (entry.expiresAt <= now()) throw expired();
        challenges.delete(challengeId);
        return { verifiedEmail: entry.email };
      } catch (error) {
        if (!accepted && error.name === 'CodeMismatchException') throw mismatch();
        challenges.delete(challengeId);
        if (['ExpiredCodeException', 'NotAuthorizedException'].includes(error.name)) throw expired();
        throw failure(error);
      } finally { busyEmails.delete(entry.email); }
    },
  };
}
