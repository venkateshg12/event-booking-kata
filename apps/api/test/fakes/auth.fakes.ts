import { randomUUID } from 'node:crypto';

import type { UserRecord, UserRepository } from '../../src/repositories/user.repository.js';
import type { AuthDeps } from '../../src/services/auth.service.js';

// In-memory versions of everything the auth service needs.
export function createFakeDeps() {
  const users: UserRecord[] = [];

  const userRepository: UserRepository = {
    findByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    async create(data) {
      const user: UserRecord = {
        id: randomUUID(),
        role: 'USER',
        createdAt: new Date(),
        ...data,
      };
      users.push(user);
      return user;
    },
  };

  const deps: AuthDeps = {
    users: userRepository,
    // A fast, readable stand-in for bcrypt.
    hasher: {
      hash: async (password) => `hashed:${password}`,
      compare: async (password, hash) => hash === `hashed:${password}`,
    },
  };

  return { deps, users };
}
