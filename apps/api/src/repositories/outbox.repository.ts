import type { PrismaClient } from '../generated/prisma/client.js';

// The only code that touches the outbox table (backend/background-jobs §3). Rows are
// written by the booking and event repositories, inside their transactions.
export type OutboxRow = { id: string; type: string; payload: unknown; attempts: number };

export interface OutboxRepository {
  /**
   * Leases up to `limit` ready PENDING rows, oldest first: their
   * availableAt moves `leaseMs` ahead, so no other relay takes them, and a
   * relay that crashes before marking them gets them back after the lease.
   */
  claim(now: Date, limit: number, leaseMs: number): Promise<OutboxRow[]>;
  markDispatched(id: string, at: Date): Promise<void>;
  /** Back to wait until `availableAt`, after a failed attempt. */
  markRetry(id: string, attempts: number, availableAt: Date, error: string): Promise<void>;
  /** Given up: no attempt is left. */
  markFailed(id: string, attempts: number, error: string): Promise<void>;
  /** When the next PENDING row is ready, or null if there is none. */
  nextAvailableAt(): Promise<Date | null>;
}

const MAX_ERROR_LENGTH = 1000;
const shortError = (error: string) => error.slice(0, MAX_ERROR_LENGTH);

export const prismaOutboxRepository = (prisma: PrismaClient): OutboxRepository => ({
  // One statement: SKIP LOCKED lets two relays claim at the same moment
  // without taking the same row, and no transaction stays open while the
  // rows go to Redis.
  async claim(now, limit, leaseMs) {
    const leaseUntil = new Date(now.getTime() + leaseMs);
    return prisma.$queryRaw<OutboxRow[]>`
      WITH picked AS (
        SELECT "id", "availableAt", "createdAt" FROM "OutboxMessage"
        WHERE "status" = 'PENDING' AND "availableAt" <= ${now}
        ORDER BY "availableAt", "createdAt"
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      ), leased AS (
        UPDATE "OutboxMessage" AS row SET "availableAt" = ${leaseUntil}
        FROM picked WHERE row."id" = picked."id"
        RETURNING row."id", row."type", row."payload", row."attempts",
                  picked."availableAt" AS "pickedAt", picked."createdAt" AS "created"
      )
      SELECT "id", "type", "payload", "attempts" FROM leased
      ORDER BY "pickedAt", "created"`;
  },

  async markDispatched(id, at) {
    await prisma.outboxMessage.update({
      where: { id },
      data: { status: 'DISPATCHED', dispatchedAt: at },
    });
  },

  async markRetry(id, attempts, availableAt, error) {
    await prisma.outboxMessage.update({
      where: { id },
      data: { attempts, availableAt, lastError: shortError(error) },
    });
  },

  async markFailed(id, attempts, error) {
    await prisma.outboxMessage.update({
      where: { id },
      data: { status: 'FAILED', attempts, lastError: shortError(error) },
    });
  },

  async nextAvailableAt() {
    const { _min } = await prisma.outboxMessage.aggregate({
      where: { status: 'PENDING' },
      _min: { availableAt: true },
    });
    return _min.availableAt;
  },
});
