import { prismaUserRepository } from '../repositories/user.repository.js';
import type { AuthDeps } from '../services/auth.service.js';
import { bcryptHasher } from '../utils/auth/password.js';
import { prisma } from './db.js';

// The real implementations. Tests can pass their own instead.
export const createDeps = (): AuthDeps => ({
  users: prismaUserRepository(prisma),
  hasher: bcryptHasher,
});
