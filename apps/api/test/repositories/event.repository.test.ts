import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '../../src/config/db.js';
import { prismaEventRepository } from '../../src/repositories/event.repository.js';

// Against the test database. The rest of the repository is tested through
// the API (test/api).
const repository = prismaEventRepository(prisma);
const DAY_MS = 24 * 60 * 60 * 1000;

const insert = (code: string, seatsAvailable: number, deletedAt: Date | null = null) =>
  prisma.event.create({
    data: {
      code,
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: new Date(Date.now() + 30 * DAY_MS),
      price: 50000,
      seatsAvailable,
      deletedAt,
    },
  });

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
});

afterAll(async () => {
  await prisma.event.deleteMany();
  await prisma.$disconnect();
});

// backend/caching §2: the seats are read live, next to the cached events.
describe('seatsFor', () => {
  it('gives the seats available of each event asked for', async () => {
    const rock = await insert('ROCK-1', 48);
    const jazz = await insert('JAZZ-1', 0);
    await insert('OTHER-1', 7);

    const seats = await repository.seatsFor([rock.id, jazz.id]);

    expect(seats).toEqual(
      new Map([
        [rock.id, { available: 48, sold: 0 }],
        [jazz.id, { available: 0, sold: 0 }],
      ]),
    );
  });

  // E16: what "selling fast" is worked out from.
  it('adds up the tickets of the confirmed bookings, and only those', async () => {
    const rock = await insert('ROCK-1', 48);
    const jazz = await insert('JAZZ-1', 10);
    const user = await prisma.user.create({
      data: { name: 'Asha', email: 'asha@example.com', passwordHash: 'x' },
    });
    const booking = (eventId: string, tickets: number, status: 'CONFIRMED' | 'CANCELLED') => ({
      userId: user.id,
      eventId,
      tickets,
      totalPrice: tickets * 50000,
      status,
    });
    await prisma.booking.createMany({
      data: [
        booking(rock.id, 3, 'CONFIRMED'),
        booking(rock.id, 2, 'CONFIRMED'),
        booking(rock.id, 7, 'CANCELLED'),
        booking(jazz.id, 1, 'CONFIRMED'),
      ],
    });

    const seats = await repository.seatsFor([rock.id, jazz.id]);

    expect(seats.get(rock.id)).toEqual({ available: 48, sold: 5 });
    expect(seats.get(jazz.id)).toEqual({ available: 10, sold: 1 });
    await prisma.booking.deleteMany();
    await prisma.user.deleteMany();
  });

  it('reads the seats as they are now', async () => {
    const rock = await insert('ROCK-1', 48);
    await prisma.event.update({ where: { id: rock.id }, data: { seatsAvailable: 45 } });

    expect((await repository.seatsFor([rock.id])).get(rock.id)).toEqual({
      available: 45,
      sold: 0,
    });
  });

  it('leaves out deleted and unknown events', async () => {
    const rock = await insert('ROCK-1', 48);
    const gone = await insert('GONE-1', 10, new Date());

    const seats = await repository.seatsFor([rock.id, gone.id, 'no-such-id']);

    expect([...seats.keys()]).toEqual([rock.id]);
  });

  it('gives an empty map for no ids', async () => {
    expect(await repository.seatsFor([])).toEqual(new Map());
  });
});
