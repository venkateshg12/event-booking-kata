import { randomUUID } from 'node:crypto';

import type {
  SessionRecord,
  SessionRepository,
} from '../../src/repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../../src/repositories/user.repository.js';
import { VerificationLinkType } from '../../src/constants/verificationLinkType.js';
import type { AuthDeps } from '../../src/services/auth.service.js';
import type { GoogleProfile } from '../../src/utils/auth/google.js';
import type { Mail } from '../../src/utils/email/mailer.js';

// In-memory versions of everything the auth service needs.
export function createFakeDeps() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, SessionRecord>();
  const links = new Map<string, { userId: string; type: VerificationLinkType; expiresAt: Date }>();
  const outbox: Mail[] = []; // every email the app "sends"
  const googleTokens = new Map<string, GoogleProfile>();
  let now = new Date();

  const find = (id: string) => users.find((user) => user.id === id)!;

  const userRepository: UserRepository = {
    findByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    findById: async (id) => users.find((user) => user.id === id) ?? null,
    async create(data) {
      const user: UserRecord = {
        id: randomUUID(),
        role: 'USER',
        createdAt: now,
        passwordHash: null,
        googleId: null,
        verified: false,
        ...data,
      };
      users.push(user);
      return user;
    },
    findByGoogleId: async (googleId) => users.find((user) => user.googleId === googleId) ?? null,
    markVerified: async (id) => Object.assign(find(id), { verified: true }),
    async resetPassword(id, passwordHash) {
      Object.assign(find(id), { passwordHash, verified: true });
    },
    async linkGoogle(id, googleId, removePassword) {
      const user = Object.assign(find(id), { googleId, verified: true });
      if (removePassword) user.passwordHash = null;
      return user;
    },
    updateName: async (id, name) => Object.assign(find(id), { name }),
    async changePassword(id, passwordHash, keepSessionId) {
      Object.assign(find(id), { passwordHash });
      for (const [sessionId, session] of sessions) {
        if (session.userId === id && sessionId !== keepSessionId) sessions.delete(sessionId);
      }
      for (const [hash, link] of links) {
        if (link.userId === id && link.type === VerificationLinkType.PasswordReset)
          links.delete(hash);
      }
    },
  };

  const sessionRepository: SessionRepository = {
    async create({ userId, refreshJti, expiresAt }) {
      const session: SessionRecord = {
        id: randomUUID(),
        userId,
        refreshJti,
        expiresAt,
        prevRefreshJti: null,
        rotatedAt: null,
      };
      sessions.set(session.id, session);
      return { ...session };
    },
    async findById(id) {
      const session = sessions.get(id);
      return session ? { ...session } : null;
    },
    async rotate(id, oldJti, newJti, rotatedAt, expiresAt) {
      const session = sessions.get(id);
      if (!session || session.refreshJti !== oldJti) return false;
      Object.assign(session, { refreshJti: newJti, prevRefreshJti: oldJti, rotatedAt, expiresAt });
      return true;
    },
    async delete(id) {
      sessions.delete(id);
    },
    async deleteByUserId(userId) {
      for (const [id, session] of sessions) {
        if (session.userId === userId) sessions.delete(id);
      }
    },
  };

  const deps: AuthDeps = {
    users: userRepository,
    sessions: sessionRepository,
    links: {
      async replace(userId, type, tokenHash, expiresAt) {
        for (const [hash, link] of links) {
          if (link.userId === userId && link.type === type) links.delete(hash);
        }
        links.set(tokenHash, { userId, type, expiresAt });
      },
      async consume(tokenHash, type, at) {
        const link = links.get(tokenHash);
        if (!link || link.type !== type || link.expiresAt <= at) return null;
        links.delete(tokenHash);
        return link.userId;
      },
    },
    mailer: {
      send: async (mail) => {
        outbox.push(mail);
      },
    },
    google: {
      verify: async (credential) => googleTokens.get(credential) ?? null,
    },
    // A fast, readable stand-in for bcrypt.
    hasher: {
      hash: async (password) => `hashed:${password}`,
      compare: async (password, hash) => hash === `hashed:${password}`,
    },
    // A clock the tests can move forward.
    clock: () => now,
  };

  return {
    deps,
    users,
    sessions,
    outbox,
    googleTokens,
    // As if every user had clicked their activation link.
    activate() {
      users.forEach((user) => (user.verified = true));
    },
    // The token inside the link of the newest email.
    lastToken: () => outbox.at(-1)!.text.match(/[a-f0-9]{64}/)![0],
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}
