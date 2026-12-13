import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/config/db.js';
import { prismaOutboxRepository } from '../../src/repositories/outbox.repository.js';

// Against the test database: the claim is raw SQL (FOR UPDATE SKIP LOCKED).
const outbox = prismaOutboxRepository(prisma);
const SECOND = 1000;
const LEASE_MS = 60 * SECOND;
const now = new Date('2027-03-01T10:00:00.000Z');
const at = (ms: number) => new Date(now.getTime() + ms);

const insert = (id: string, changes: object = {}) =>
  prisma.outboxMessage.create({
    data: {
      id,
      type: 'booking.confirmed',
      payload: { bookingId: `booking-${id}` },
      availableAt: at(-SECOND),
      ...changes,
    },
  });

const row = (id: string) => prisma.outboxMessage.findUniqueOrThrow({ where: { id } });

beforeEach(async () => {
  await prisma.outboxMessage.deleteMany();
});

afterAll(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.$disconnect();
});

describe('claim', () => {
  it('returns the ready PENDING rows, oldest first, up to the limit', async () => {
    await insert('b', { availableAt: at(-2 * SECOND) });
    await insert('c', { availableAt: at(-SECOND) });
    await insert('a', { availableAt: at(-3 * SECOND) });
    await insert('later', { availableAt: at(SECOND) });
    await insert('sent', { status: 'DISPATCHED' });
    await insert('dead', { status: 'FAILED' });

    const claimed = await outbox.claim(now, 2, LEASE_MS);

    expect(claimed).toEqual([
      { id: 'a', type: 'booking.confirmed', payload: { bookingId: 'booking-a' }, attempts: 0 },
      { id: 'b', type: 'booking.confirmed', payload: { bookingId: 'booking-b' }, attempts: 0 },
    ]);
  });

  it('leases what it claims: not claimed again until the lease ends', async () => {
    await insert('a');

    expect(await outbox.claim(now, 50, LEASE_MS)).toHaveLength(1);
    expect(await outbox.claim(at(LEASE_MS - SECOND), 50, LEASE_MS)).toEqual([]);
    // A relay that crashed after claiming: the row comes back.
    expect(await outbox.claim(at(LEASE_MS), 50, LEASE_MS)).toHaveLength(1);
    expect((await row('a')).status).toBe('PENDING');
  });

  it('never gives one row to two claims at the same moment', async () => {
    for (let n = 0; n < 40; n++) await insert(`row-${String(n).padStart(2, '0')}`);

    const [first, second] = await Promise.all([
      outbox.claim(now, 25, LEASE_MS),
      outbox.claim(now, 25, LEASE_MS),
    ]);

    const ids = [...first!, ...second!].map((claimed) => claimed.id);
    expect(ids).toHaveLength(40);
    expect(new Set(ids).size).toBe(40);
  });
});

describe('marking', () => {
  it('marks a row dispatched, with the time', async () => {
    await insert('a');

    await outbox.markDispatched('a', now);

    expect(await row('a')).toMatchObject({ status: 'DISPATCHED', dispatchedAt: now });
  });

  it('puts a row back for later, with the attempt and the error', async () => {
    await insert('a');

    await outbox.markRetry('a', 3, at(4 * SECOND), 'Redis is down');

    expect(await row('a')).toMatchObject({
      status: 'PENDING',
      attempts: 3,
      availableAt: at(4 * SECOND),
      lastError: 'Redis is down',
    });
  });

  it('marks a row FAILED', async () => {
    await insert('a');

    await outbox.markFailed('a', 20, 'Redis is down');

    expect(await row('a')).toMatchObject({
      status: 'FAILED',
      attempts: 20,
      lastError: 'Redis is down',
    });
    expect(await outbox.claim(at(60 * 60 * SECOND), 50, LEASE_MS)).toEqual([]);
  });

  it('keeps only the start of a very long error', async () => {
    await insert('a');

    await outbox.markRetry('a', 1, at(SECOND), 'x'.repeat(5000));

    expect((await row('a')).lastError).toHaveLength(1000);
  });
});

describe('nextAvailableAt', () => {
  it('gives the time the next PENDING row is ready, or null', async () => {
    expect(await outbox.nextAvailableAt()).toBeNull();

    await insert('sent', { status: 'DISPATCHED', availableAt: at(-60 * SECOND) });
    await insert('a', { availableAt: at(5 * SECOND) });
    await insert('b', { availableAt: at(2 * SECOND) });

    expect(await outbox.nextAvailableAt()).toEqual(at(2 * SECOND));
  });
});
