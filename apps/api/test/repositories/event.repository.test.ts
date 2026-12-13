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
        [rock.id, 48],
        [jazz.id, 0],
      ]),
    );
  });

  it('reads the seats as they are now', async () => {
    const rock = await insert('ROCK-1', 48);
    await prisma.event.update({ where: { id: rock.id }, data: { seatsAvailable: 45 } });

    expect((await repository.seatsFor([rock.id])).get(rock.id)).toBe(45);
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
