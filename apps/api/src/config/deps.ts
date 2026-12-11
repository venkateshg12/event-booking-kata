import { prismaSessionRepository } from '../repositories/session.repository.js';
import { prismaUserRepository } from '../repositories/user.repository.js';
import type { AuthDeps } from '../services/auth.service.js';
import { bcryptHasher } from '../utils/auth/password.js';
import { systemClock } from '../utils/date/date.js';
import { prisma } from './db.js';

// The real implementations. Tests can pass their own instead.
export const createDeps = (): AuthDeps => ({
  users: prismaUserRepository(prisma),
  sessions: prismaSessionRepository(prisma),
  hasher: bcryptHasher,
  clock: systemClock,
});
