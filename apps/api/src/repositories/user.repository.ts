import { CONFLICT } from '../constants/http.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Role } from '../types/auth.types.js';
import { AppError } from '../utils/errors/appError.js';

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
  async create(data) {
    try {
      return await prisma.user.create({ data });
    } catch (error) {
      // P2002 = unique constraint broken. Two sign-ups with the same email at
      // the same moment both pass the service's check; the index stops one.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(CONFLICT, 'Email is already registered');
      }
      throw error;
    }
  },
});
