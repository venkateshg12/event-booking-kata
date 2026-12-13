import { CONFLICT } from '../constants/http.js';
import { VerificationLinkType } from '../constants/verificationLinkType.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Role } from '../types/auth.types.js';
import { AppError } from '../utils/errors/appError.js';

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  verified: boolean;
  role: Role;
  createdAt: Date;
};

export type NewUser = {
  name: string;
  email: string;
  // Google accounts have no password, and are already verified.
  passwordHash?: string;
  googleId?: string;
  verified?: boolean;
};

// What the auth service needs from storage. Tests use an in-memory version.
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  findByGoogleId(googleId: string): Promise<UserRecord | null>;
  create(data: NewUser): Promise<UserRecord>;
  markVerified(id: string): Promise<UserRecord>;
  /** A reset link proves the user owns the email, so this also verifies them. */
  resetPassword(id: string, passwordHash: string): Promise<void>;
  linkGoogle(id: string, googleId: string, removePassword: boolean): Promise<UserRecord>;
  updateName(id: string, name: string): Promise<UserRecord>;
  /**
   * Saves the new password, logs out every other device and removes the unused
   * reset links, all or nothing (U1).
   */
  changePassword(id: string, passwordHash: string, keepSessionId: string): Promise<void>;
}

export const prismaUserRepository = (prisma: PrismaClient): UserRepository => ({
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
  findById: (id) => prisma.user.findUnique({ where: { id } }),
  findByGoogleId: (googleId) => prisma.user.findUnique({ where: { googleId } }),
  markVerified: (id) => prisma.user.update({ where: { id }, data: { verified: true } }),
  async resetPassword(id, passwordHash) {
    await prisma.user.update({ where: { id }, data: { passwordHash, verified: true } });
  },
  linkGoogle: (id, googleId, removePassword) =>
    prisma.user.update({
      where: { id },
      data: { googleId, verified: true, ...(removePassword && { passwordHash: null }) },
    }),
  updateName: (id, name) => prisma.user.update({ where: { id }, data: { name } }),
  async changePassword(id, passwordHash, keepSessionId) {
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash } }),
      prisma.session.deleteMany({ where: { userId: id, id: { not: keepSessionId } } }),
      prisma.verificationLink.deleteMany({
        where: { userId: id, type: VerificationLinkType.PasswordReset },
      }),
    ]);
  },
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

// Not part of UserRepository: only the seed script can make an admin.
export const upsertAdmin = (
  prisma: PrismaClient,
  data: { name: string; email: string; passwordHash: string },
) => {
  // Verified, because nobody is going to email the admin an activation link.
  const admin = { ...data, role: 'ADMIN' as const, verified: true };
  return prisma.user.upsert({ where: { email: data.email }, create: admin, update: admin });
};
