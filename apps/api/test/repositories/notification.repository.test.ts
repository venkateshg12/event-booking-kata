import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/config/db.js';
import { prismaNotificationRepository } from '../../src/repositories/notification.repository.js';
import { prismaSentEmailRepository } from '../../src/repositories/sentEmail.repository.js';

// What the email jobs read, fresh, by id (backend/background-jobs §3), against the test
// database.
const reads = prismaNotificationRepository(prisma);
const sentEmails = prismaSentEmailRepository(prisma);
const DAY_MS = 24 * 60 * 60 * 1000;
const startsAt = new Date(Date.now() + 30 * DAY_MS);

const user = (name: string) =>
  prisma.user.create({
    data: { name, email: `${name.toLowerCase()}@example.com`, passwordHash: 'x', verified: true },
  });

const event = (code: string, deletedAt: Date | null = null) =>
  prisma.event.create({
    data: {
      code,
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt,
      price: 50000,
      seatsAvailable: 10,
      deletedAt,
    },
  });

const booking = (
  userId: string,
  eventId: string,
  tickets: number,
  cancelledAt: Date | null = null,
) =>
  prisma.booking.create({
    data: {
      userId,
      eventId,
      tickets,
      totalPrice: tickets * 50000,
      status: cancelledAt ? 'CANCELLED' : 'CONFIRMED',
      cancelledAt,
    },
  });

const clear = async () => {
  await prisma.sentEmail.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

beforeEach(clear);
afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

describe('bookingEmail', () => {
  it('gives the booking with its booker and event', async () => {
    const asha = await user('Asha');
    const rock = await event('ROCK-1');
    const { id } = await booking(asha.id, rock.id, 2);

    expect(await reads.bookingEmail(id)).toEqual({
      status: 'CONFIRMED',
      tickets: 2,
      totalPrice: 100000,
      user: { name: 'Asha', email: 'asha@example.com' },
      event: { name: 'Rock Night', venue: 'Palace Grounds', startsAt },
    });
  });

  it('gives null for an unknown booking', async () => {
    expect(await reads.bookingEmail('no-such-booking')).toBeNull();
  });
});

describe('a deleted event', () => {
  // Deleting cancels the confirmed bookings with cancelledAt = deletedAt; a
  // booking the user had cancelled earlier is not part of it.
  const deletedAt = new Date();
  const earlier = new Date(deletedAt.getTime() - DAY_MS);

  it("gives one user's bookings that the delete cancelled", async () => {
    const asha = await user('Asha');
    const rock = await event('ROCK-1', deletedAt);
    await booking(asha.id, rock.id, 2, deletedAt);
    await booking(asha.id, rock.id, 1, deletedAt);
    await booking(asha.id, rock.id, 4, earlier);

    expect(await reads.eventCancelledEmail(rock.id, asha.id)).toEqual({
      user: { name: 'Asha', email: 'asha@example.com' },
      event: { name: 'Rock Night', venue: 'Palace Grounds', startsAt },
      bookings: expect.arrayContaining([
        { tickets: 2, totalPrice: 100000 },
        { tickets: 1, totalPrice: 50000 },
      ]),
    });
    expect((await reads.eventCancelledEmail(rock.id, asha.id))!.bookings).toHaveLength(2);
  });

  it('gives null when there is nothing to tell', async () => {
    const asha = await user('Asha');
    const live = await event('LIVE-1');
    const gone = await event('GONE-1', deletedAt);
    await booking(asha.id, live.id, 1);
    await booking(asha.id, gone.id, 1, earlier);

    expect(await reads.eventCancelledEmail(live.id, asha.id)).toBeNull(); // not deleted
    expect(await reads.eventCancelledEmail(gone.id, asha.id)).toBeNull(); // cancelled before
    expect(await reads.eventCancelledEmail('no-such-event', asha.id)).toBeNull();
  });

  it('lists each user the delete cancelled once, in pages', async () => {
    const rock = await event('ROCK-1', deletedAt);
    const users = [];
    for (let n = 0; n < 5; n++) {
      const someone = await user(`User${n}`);
      users.push(someone.id);
      await booking(someone.id, rock.id, 1, deletedAt);
      await booking(someone.id, rock.id, 1, deletedAt); // two bookings, one entry
    }
    const earlyCanceller = await user('Early');
    await booking(earlyCanceller.id, rock.id, 1, earlier);

    const first = await reads.cancelledBookers(rock.id, null, 2);
    const second = await reads.cancelledBookers(rock.id, first!.at(-1)!, 2);
    const third = await reads.cancelledBookers(rock.id, second!.at(-1)!, 2);
    const done = await reads.cancelledBookers(rock.id, third!.at(-1)!, 2);

    expect([first, second, third].map((page) => page!.length)).toEqual([2, 2, 1]);
    expect(done).toEqual([]);
    expect([...first!, ...second!, ...third!].sort()).toEqual([...users].sort());
  });

  it('gives null for an event that is not deleted', async () => {
    const live = await event('LIVE-1');

    expect(await reads.cancelledBookers(live.id, null, 100)).toBeNull();
  });
});

describe('sentEmails', () => {
  it('remembers a key once it is recorded, and a second record is harmless', async () => {
    const at = new Date();
    expect(await sentEmails.has('booking-confirmed_b1')).toBe(false);

    await sentEmails.record('booking-confirmed_b1', at);
    await sentEmails.record('booking-confirmed_b1', at);

    expect(await sentEmails.has('booking-confirmed_b1')).toBe(true);
    expect(await prisma.sentEmail.count()).toBe(1);
  });
});
