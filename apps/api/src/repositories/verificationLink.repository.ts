import type { VerificationLinkType } from '../constants/verificationLinkType.js';
import type { PrismaClient } from '../generated/prisma/client.js';

export interface VerificationLinkRepository {
  /** Saves a new link and removes the user's older links of the same type. */
  replace(
    userId: string,
    type: VerificationLinkType,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /** Uses up a valid link and returns its user's id. A link works only once. */
  consume(tokenHash: string, type: VerificationLinkType, now: Date): Promise<string | null>;
}

export const prismaVerificationLinkRepository = (
  prisma: PrismaClient,
): VerificationLinkRepository => ({
  async replace(userId, type, tokenHash, expiresAt) {
    await prisma.$transaction([
      prisma.verificationLink.deleteMany({ where: { userId, type } }),
      prisma.verificationLink.create({ data: { userId, type, tokenHash, expiresAt } }),
    ]);
  },
  async consume(tokenHash, type, now) {
    const link = await prisma.verificationLink.findUnique({ where: { tokenHash } });
    if (!link || link.type !== type || link.expiresAt <= now) return null;

    // If two requests arrive together, only one of them deletes the row.
    const { count } = await prisma.verificationLink.deleteMany({ where: { id: link.id } });
    return count === 1 ? link.userId : null;
  },
});
