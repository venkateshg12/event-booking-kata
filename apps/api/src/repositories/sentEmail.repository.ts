import type { PrismaClient } from '../generated/prisma/client.js';

// Which email jobs were sent, by job id (backend/background-jobs §5).
export interface SentEmailRepository {
  has(key: string): Promise<boolean>;
  /** A second record of the same key is harmless. */
  record(key: string, at: Date): Promise<void>;
}

export const prismaSentEmailRepository = (prisma: PrismaClient): SentEmailRepository => ({
  has: async (key) => (await prisma.sentEmail.findUnique({ where: { key } })) !== null,
  async record(key, at) {
    await prisma.sentEmail.createMany({ data: [{ key, sentAt: at }], skipDuplicates: true });
  },
});
