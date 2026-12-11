import { randomUUID } from 'node:crypto';

import type { LoginInSchema, PublicUser, RegisterSchema } from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CONFLICT, UNAUTHORIZED } from '../constants/http.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../repositories/user.repository.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/auth/jwt.js';
import type { PasswordHasher } from '../utils/auth/password.js';
import { THIRTY_DAYS_MS, type Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';

// Everything the service needs, passed in from outside so tests can use fakes.
export type AuthDeps = {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  clock: Clock;
};

// Two browser tabs can refresh at the same moment. For this long, the
// token that was just replaced is still accepted.
const REUSE_GRACE_MS = 10 * 1000;

const INVALID_LOGIN = 'Invalid email or password';

// Never send the password hash to the client.
const toPublicUser = ({ id, name, email, role, createdAt }: UserRecord): PublicUser => ({
  id,
  name,
  email,
  role,
  createdAt: createdAt.toISOString(),
});

export function createAuthService({ users, sessions, hasher, clock }: AuthDeps) {
  const thirtyDaysFromNow = () => new Date(clock().getTime() + THIRTY_DAYS_MS);

  const startSession = async (user: UserRecord, userAgent?: string) => {
    const jti = randomUUID();
    const session = await sessions.create({
      userId: user.id,
      userAgent,
      refreshJti: jti,
      expiresAt: thirtyDaysFromNow(),
    });

    return {
      user: toPublicUser(user),
      accessToken: signAccessToken({ userId: user.id, sessionId: session.id, role: user.role }),
      refreshToken: signRefreshToken({ sessionId: session.id, jti }),
    };
  };

  return {
    async register({ name, email, password }: RegisterSchema) {
      appAssert(!(await users.findByEmail(email)), CONFLICT, 'Email is already registered');

      const passwordHash = await hasher.hash(password);
      const user = await users.create({ name, email, passwordHash });
      return toPublicUser(user);
    },

    async login({ email, password, userAgent }: LoginInSchema) {
      const user = await users.findByEmail(email);
      // Same message for both cases, so nobody can find out which emails exist.
      appAssert(user?.passwordHash, UNAUTHORIZED, INVALID_LOGIN);
      appAssert(await hasher.compare(password, user.passwordHash), UNAUTHORIZED, INVALID_LOGIN);

      return startSession(user, userAgent);
    },

    // Each refresh token works once. Seeing an old one again means it was
    // copied, so the whole session is deleted.
    async refresh(refreshToken: string) {
      const invalid = [
        UNAUTHORIZED,
        'Please log in again',
        appErrorCode.InvalidAccessToken,
      ] as const;

      const { payload } = verifyRefreshToken(refreshToken);
      appAssert(payload, ...invalid);

      const now = clock();
      const session = await sessions.findById(payload.sessionId);
      appAssert(session && session.expiresAt > now, ...invalid);

      const user = await users.findById(session.userId);
      appAssert(user, ...invalid);

      let jti: string = randomUUID();
      const rotated = await sessions.rotate(session.id, payload.jti, jti, now, thirtyDaysFromNow());

      if (!rotated) {
        const latest = await sessions.findById(session.id);
        const justReplaced =
          latest?.prevRefreshJti === payload.jti &&
          latest.rotatedAt !== null &&
          now.getTime() - latest.rotatedAt.getTime() < REUSE_GRACE_MS;

        if (!latest || !justReplaced) {
          await sessions.delete(session.id);
          appAssert(false, ...invalid);
        }
        // The other tab already rotated: hand out the current token.
        jti = latest.refreshJti;
      }

      return {
        accessToken: signAccessToken({ userId: user.id, sessionId: session.id, role: user.role }),
        refreshToken: signRefreshToken({ sessionId: session.id, jti }),
      };
    },

    logout: (sessionId: string) => sessions.delete(sessionId),

    async getUser(userId: string) {
      const user = await users.findById(userId);
      appAssert(user, UNAUTHORIZED, 'Please log in again', appErrorCode.InvalidAccessToken);
      return toPublicUser(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
