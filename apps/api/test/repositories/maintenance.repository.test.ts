import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/config/db.js';
import {
  KEEP_DAYS,
  prismaMaintenanceRepository,
} from '../../src/repositories/maintenance.repository.js';

// backend/background-jobs J6: the nightly cleanup deletes what can never be used again,
// and nothing else. Used links are already gone: using one deletes it.
const maintenance = prismaMaintenanceRepository(prisma);
const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date('2027-03-10T03:00:00.000Z');
const at = (ms: number) => new Date(now.getTime() + ms);

let userId: string;

const ids = async () => ({
  sessions: (await prisma.session.findMany({ orderBy: { refreshJti: 'asc' } })).map(
    (row) => row.refreshJti,
  ),
  links: (await prisma.verificationLink.findMany({ orderBy: { tokenHash: 'asc' } })).map(
    (row) => row.tokenHash,
  ),
  outbox: (await prisma.outboxMessage.findMany({ orderBy: { id: 'asc' } })).map((row) => row.id),
  sentEmails: (await prisma.sentEmail.findMany({ orderBy: { key: 'asc' } })).map((row) => row.key),
});

const session = (refreshJti: string, expiresAt: Date) =>
  prisma.session.create({ data: { userId, refreshJti, expiresAt } });
const link = (tokenHash: string, expiresAt: Date) =>
  prisma.verificationLink.create({
    data: { userId, type: 'password_reset', tokenHash, expiresAt },
  });
const outboxRow = (id: string, status: 'PENDING' | 'DISPATCHED' | 'FAILED', createdAt: Date) =>
  prisma.outboxMessage.create({
    data: { id, type: 'booking.confirmed', payload: { bookingId: id }, status, createdAt },
  });

beforeEach(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.sentEmail.deleteMany();
  await prisma.user.deleteMany(); // sessions and links go with their users
  ({ id: userId } = await prisma.user.create({
    data: { name: 'Asha Rao', email: 'asha@example.com', verified: true },
  }));
});

afterAll(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.sentEmail.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('cleanup', () => {
  it('keeps 7 days of outbox rows and sent-email keys', () => {
    expect(KEEP_DAYS).toBe(7);
  });

  it('deletes expired sessions and keeps the live ones', async () => {
    await session('expired', at(-1));
    await session('live', at(DAY_MS));

    await maintenance.cleanup(now);

    expect((await ids()).sessions).toEqual(['live']);
  });

  it('deletes expired links and keeps the ones still usable', async () => {
    await link('expired', at(-1));
    await link('live', at(60_000));

    await maintenance.cleanup(now);

    expect((await ids()).links).toEqual(['live']);
  });

  it('deletes sent and failed outbox rows older than 7 days, and never a pending one', async () => {
    const old = at(-KEEP_DAYS * DAY_MS - 1);
    const recent = at(-KEEP_DAYS * DAY_MS + 60_000);
    await outboxRow('old-dispatched', 'DISPATCHED', old);
    await outboxRow('old-failed', 'FAILED', old);
    await outboxRow('old-pending', 'PENDING', old);
    await outboxRow('recent-dispatched', 'DISPATCHED', recent);

    await maintenance.cleanup(now);

    expect((await ids()).outbox).toEqual(['old-pending', 'recent-dispatched']);
  });

  it('deletes sent-email keys older than 7 days', async () => {
    await prisma.sentEmail.create({ data: { key: 'old', sentAt: at(-KEEP_DAYS * DAY_MS - 1) } });
    await prisma.sentEmail.create({ data: { key: 'recent', sentAt: at(-DAY_MS) } });

    await maintenance.cleanup(now);

    expect((await ids()).sentEmails).toEqual(['recent']);
  });

  it('says how many rows of each kind it deleted', async () => {
    await session('expired', at(-1));
    await link('expired', at(-1));
    await outboxRow('old', 'DISPATCHED', at(-KEEP_DAYS * DAY_MS - 1));

    expect(await maintenance.cleanup(now)).toEqual({
      sessions: 1,
      links: 1,
      outbox: 1,
      sentEmails: 0,
    });
  });

  it('leaves users alone', async () => {
    await maintenance.cleanup(now);

    expect(await prisma.user.count()).toBe(1);
  });
});
