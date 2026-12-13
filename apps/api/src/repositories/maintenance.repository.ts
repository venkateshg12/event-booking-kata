import type { PrismaClient } from '../generated/prisma/client.js';

// Outbox rows and sent-email keys are kept this long: as long as BullMQ keeps
// a failed job for an admin to retry (backend/background-jobs §4).
export const KEEP_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type CleanupCounts = { sessions: number; links: number; outbox: number; sentEmails: number };

export interface MaintenanceRepository {
  /** Deletes what can never be used again, as of `now`. */
  cleanup(now: Date): Promise<CleanupCounts>;
}

export const prismaMaintenanceRepository = (prisma: PrismaClient): MaintenanceRepository => ({
  async cleanup(now) {
    const keptSince = new Date(now.getTime() - KEEP_DAYS * DAY_MS);
    // Independent deletes, each its own statement: nothing to roll back
    // together, and no long transaction.
    const sessions = await prisma.session.deleteMany({ where: { expiresAt: { lte: now } } });
    // A used link is deleted when it is used, so only expired ones are left.
    const links = await prisma.verificationLink.deleteMany({ where: { expiresAt: { lte: now } } });
    // Never a PENDING row, however old: that is an email not sent yet.
    const outbox = await prisma.outboxMessage.deleteMany({
      where: { status: { in: ['DISPATCHED', 'FAILED'] }, createdAt: { lt: keptSince } },
    });
    const sentEmails = await prisma.sentEmail.deleteMany({ where: { sentAt: { lt: keptSince } } });
    return {
      sessions: sessions.count,
      links: links.count,
      outbox: outbox.count,
      sentEmails: sentEmails.count,
    };
  },
});
