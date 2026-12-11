import { randomUUID } from 'node:crypto';

import type {
  SessionRecord,
  SessionRepository,
} from '../../src/repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../../src/repositories/user.repository.js';
import type { AuthDeps } from '../../src/services/auth.service.js';

// In-memory versions of everything the auth service needs.
export function createFakeDeps() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, SessionRecord>();
  let now = new Date();

  const userRepository: UserRepository = {
    findByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    findById: async (id) => users.find((user) => user.id === id) ?? null,
    async create(data) {
      const user: UserRecord = {
        id: randomUUID(),
        role: 'USER',
        createdAt: now,
        ...data,
      };
      users.push(user);
      return user;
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
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}
