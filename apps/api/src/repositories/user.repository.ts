import type { PrismaClient } from '../generated/prisma/client.js';
import type { Role } from '../types/auth.types.js';

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  role: Role;
  createdAt: Date;
};

export type NewUser = {
  name: string;
  email: string;
  passwordHash: string;
};

// What the auth service needs from storage. Tests use an in-memory version.
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(data: NewUser): Promise<UserRecord>;
}

export const prismaUserRepository = (prisma: PrismaClient): UserRepository => ({
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
  findById: (id) => prisma.user.findUnique({ where: { id } }),
  // `role` is never passed in, so every new account gets the default: USER.
  create: (data) => prisma.user.create({ data }),
});
