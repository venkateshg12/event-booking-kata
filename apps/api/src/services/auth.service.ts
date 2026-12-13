import { randomBytes, randomUUID } from 'node:crypto';

import type {
  ChangePasswordSchema,
  LoginInSchema,
  PublicUser,
  RegisterSchema,
} from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { BAD_REQUEST, CONFLICT, FORBIDDEN, UNAUTHORIZED } from '../constants/http.js';
import { VerificationLinkType } from '../constants/verificationLinkType.js';
import { createInlineJobQueue, type JobQueue } from '../jobs/jobQueue.js';
import { processAuthActivation, processAuthReset } from '../jobs/processors/authEmails.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../repositories/user.repository.js';
import type { VerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { GoogleVerifier } from '../utils/auth/google.js';
import {
  readExpiredAccessToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../utils/auth/jwt.js';
import type { PasswordHasher } from '../utils/auth/password.js';
import { hashToken } from '../utils/auth/token.js';
import { THIRTY_DAYS_MS, type Clock } from '../utils/date/date.js';
import type { Mailer } from '../utils/email/mailer.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { AppError } from '../utils/errors/appError.js';

// Everything the service needs, passed in from outside so tests can use fakes.
export type AuthDeps = {
  users: UserRepository;
  sessions: SessionRepository;
  links: VerificationLinkRepository;
  hasher: PasswordHasher;
  mailer: Mailer;
  google: GoogleVerifier;
  clock: Clock;
  // Where the link emails go (backend/background-jobs §3). Without one, a job runs here
  // and now, and the request waits for it: tests read the email right after
  // the reply. The server always passes its own (see startJobs).
  jobQueue?: JobQueue;
};

// Two browser tabs can refresh at the same moment. For this long, the
// token that was just replaced is still accepted.
const REUSE_GRACE_MS = 10 * 1000;

const INVALID_LOGIN = 'Invalid email or password';
// Same reply whether or not the account exists, so nobody can find out.
export const ACTIVATION_SENT = 'If that account needs activating, we have sent a new link.';
export const RESET_SENT = 'If an account with that email exists, we have sent a reset link.';
const NO_PASSWORD = 'This account has no password. Use Forgot password to set one.';

// Never send the password hash to the client, only whether there is one.
const toPublicUser = (user: UserRecord): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt.toISOString(),
  hasPassword: user.passwordHash !== null,
});

export function createAuthService(deps: AuthDeps) {
  const { users, sessions, links, hasher, mailer, google, clock } = deps;
  const jobQueue =
    deps.jobQueue ??
    createInlineJobQueue(() => {
      const emailDeps = {
        users,
        links,
        mailer,
        now: clock,
        // One run per job: nothing to send twice.
        sentEmails: { has: async () => false, record: async () => {} },
      };
      return {
        'auth.activation': processAuthActivation(emailDeps),
        'auth.reset': processAuthReset(emailDeps),
      };
    });

  // Made once, by the same hasher (so with the same bcrypt cost as real
  // hashes), from random bytes nobody knows.
  let standIn: Promise<string> | undefined;
  const standInHash = () => (standIn ??= hasher.hash(randomBytes(32).toString('hex')));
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

  // Adds the job; the worker makes the link and sends it. The reply is the
  // same whether or not that works: the user can always ask for a new link.
  const emailLink = async (user: UserRecord, type: VerificationLinkType) => {
    const name = type === VerificationLinkType.EmailVerification ? 'auth.activation' : 'auth.reset';
    const jobId = `${name.replace('.', '-')}_${user.id}_${randomUUID()}`;
    try {
      await jobQueue.add(name, { userId: user.id }, { jobId });
    } catch (error) {
      console.error('Could not send email', error);
    }
  };

  // Behind `authenticate`: the account may have gone since the token was made.
  const loggedInUser = async (userId: string) => {
    const user = await users.findById(userId);
    appAssert(user, UNAUTHORIZED, 'Please log in again', appErrorCode.InvalidAccessToken);
    return user;
  };

  // Uses up an emailed link and returns its user's id.
  const useLink = async (token: string, type: VerificationLinkType) => {
    const userId = await links.consume(hashToken(token), type, clock());
    appAssert(userId, BAD_REQUEST, 'This link is invalid or has expired');
    return userId;
  };

  return {
    async register({ name, email, password }: RegisterSchema) {
      appAssert(!(await users.findByEmail(email)), CONFLICT, 'Email is already registered');

      const passwordHash = await hasher.hash(password);
      const user = await users.create({ name, email, passwordHash });
      await emailLink(user, VerificationLinkType.EmailVerification);
      return toPublicUser(user);
    },

    async login({ email, password, userAgent }: LoginInSchema) {
      const user = await users.findByEmail(email);
      // Same message and the same work for every failure, so neither the
      // reply nor its timing tells which emails exist: without a password
      // hash, the password is compared against a stand-in that matches
      // nothing anyone can type.
      const matches = await hasher.compare(password, user?.passwordHash ?? (await standInHash()));
      appAssert(user?.passwordHash && matches, UNAUTHORIZED, INVALID_LOGIN);

      // Checked after the password, so only the owner learns the account's state.
      if (!user.verified) {
        await emailLink(user, VerificationLinkType.EmailVerification);
        appAssert(
          false,
          FORBIDDEN,
          'Please activate your account. We have emailed you a new link.',
          appErrorCode.EmailNotVerified,
        );
      }

      return startSession(user, userAgent);
    },

    // Clicking the activation link also logs the user in.
    async verifyEmail(token: string, userAgent?: string) {
      const userId = await useLink(token, VerificationLinkType.EmailVerification);
      return startSession(await users.markVerified(userId), userAgent);
    },

    async resendActivation(email: string) {
      const user = await users.findByEmail(email);
      if (user && !user.verified) await emailLink(user, VerificationLinkType.EmailVerification);
      return { message: ACTIVATION_SENT };
    },

    async forgotPassword(email: string) {
      const user = await users.findByEmail(email);
      if (user) await emailLink(user, VerificationLinkType.PasswordReset);
      return { message: RESET_SENT };
    },

    async resetPassword(token: string, password: string) {
      const userId = await useLink(token, VerificationLinkType.PasswordReset);
      await users.resetPassword(userId, await hasher.hash(password));
      // Log out every device: whoever knew the old password loses access.
      await sessions.deleteByUserId(userId);
      return { message: 'Password reset successful. Please log in.' };
    },

    // Sign-in and sign-up in one: the account is created the first time.
    async loginWithGoogle(credential: string, userAgent?: string) {
      const profile = await google.verify(credential);
      appAssert(profile, UNAUTHORIZED, 'Google sign-in failed');

      let user = await users.findByGoogleId(profile.googleId);

      if (!user) {
        const existing = await users.findByEmail(profile.email);
        // If the account was never activated, someone else may have made it with
        // this email, so its password is removed.
        user = existing
          ? await users.linkGoogle(existing.id, profile.googleId, !existing.verified)
          : await users.create({ ...profile, verified: true });
      }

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

    // Who this access token belongs to, for the web app's start-up check.
    // null means nobody, and the token can never work again. Only an expired
    // token of a live session is an error (401), so the app refreshes it.
    async sessionUser(accessToken: string) {
      const { payload } = readExpiredAccessToken(accessToken); // signature checked, not the age
      if (!payload) return null;

      const session = await sessions.findById(payload.sessionId);
      if (!session || session.expiresAt <= clock()) return null;

      const { expired } = verifyAccessToken(accessToken);
      appAssert(!expired, UNAUTHORIZED, 'Token expired', appErrorCode.TokenExpired);

      const user = await users.findById(session.userId);
      return user ? toPublicUser(user) : null;
    },

    async getUser(userId: string) {
      return toPublicUser(await loggedInUser(userId));
    },

    async updateName(userId: string, name: string) {
      await loggedInUser(userId);
      return toPublicUser(await users.updateName(userId, name));
    },

    // U1: this device stays logged in; whoever else knew the old password does not.
    async changePassword(
      userId: string,
      sessionId: string,
      { currentPassword, password }: ChangePasswordSchema,
    ) {
      const user = await loggedInUser(userId);
      appAssert(user.passwordHash, BAD_REQUEST, NO_PASSWORD);
      if (!(await hasher.compare(currentPassword, user.passwordHash))) {
        const message = 'Wrong current password';
        throw new AppError(BAD_REQUEST, message, undefined, 'currentPassword');
      }
      await users.changePassword(userId, await hasher.hash(password), sessionId);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
