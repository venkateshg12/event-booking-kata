import type { PrismaClient } from '../generated/prisma/client.js';

export type SessionRecord = {
  id: string;
  userId: string;
  refreshJti: string;
  prevRefreshJti: string | null;
  rotatedAt: Date | null;
  expiresAt: Date;
};

export type NewSession = {
  userId: string;
  userAgent?: string;
  refreshJti: string;
  expiresAt: Date;
};

export interface SessionRepository {
  create(data: NewSession): Promise<SessionRecord>;
  findById(id: string): Promise<SessionRecord | null>;
  /** Swaps the refresh token id, only if `oldJti` is still current. Returns false otherwise. */
  rotate(id: string, oldJti: string, newJti: string, now: Date, expiresAt: Date): Promise<boolean>;
  delete(id: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
}

export const prismaSessionRepository = (prisma: PrismaClient): SessionRepository => ({
  create: (data) => prisma.session.create({ data }),
  findById: (id) => prisma.session.findUnique({ where: { id } }),
  async rotate(id, oldJti, newJti, now, expiresAt) {
    // One conditional update, so two refreshes at once can't both win.
    const { count } = await prisma.session.updateMany({
      where: { id, refreshJti: oldJti },
      data: { refreshJti: newJti, prevRefreshJti: oldJti, rotatedAt: now, expiresAt },
    });
    return count === 1;
  },
  async delete(id) {
    // deleteMany: deleting a session that is already gone is not an error.
    await prisma.session.deleteMany({ where: { id } });
  },
  async deleteByUserId(userId) {
    await prisma.session.deleteMany({ where: { userId } });
  },
});
