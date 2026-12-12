import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('a request body over the limit', () => {
  it('returns 413 with a clear message, not 500', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(200_000) }))
      .expect(413);

    expect(res.body).toEqual({
      status: 'error',
      data: null,
      errors: [{ message: 'The request is too large' }],
    });
  });
});

// The last line of defence: rules the API checks are also kept by the
// database, so no code path (a script, a seed, a bug) can break them.
describe('the database refuses impossible rows', () => {
  const event = (changes: object = {}) =>
    prisma.event.create({
      data: {
        code: `EVENT-${Math.random().toString(36).slice(2, 8)}`,
        name: 'Rock Night',
        venue: 'Palace Grounds',
        category: 'concert',
        startsAt: new Date(Date.now() + 30 * DAY_MS),
        price: 50000,
        seatsAvailable: 10,
        ...changes,
      },
    });

  const booking = async (changes: object = {}) => {
    const user = await prisma.user.create({
      data: { name: 'Asha', email: `asha-${Math.random()}@example.com`, verified: true },
    });
    const { id } = await event();
    return prisma.booking.create({
      data: { userId: user.id, eventId: id, tickets: 1, totalPrice: 50000, ...changes },
    });
  };

  it.each([
    ['seats below 0', { seatsAvailable: -1 }],
    ['seats over 1,000,000', { seatsAvailable: 1_000_001 }],
    ['a price below 0', { price: -1 }],
  ])('an event with %s', async (_case, changes) => {
    await expect(event(changes)).rejects.toThrow();
  });

  it('seats taken below 0 by an update', async () => {
    const { id } = await event({ seatsAvailable: 1 });

    await expect(
      prisma.event.update({ where: { id }, data: { seatsAvailable: { decrement: 2 } } }),
    ).rejects.toThrow();
  });

  it.each([
    ['0 tickets', { tickets: 0 }],
    ['a total below 0', { totalPrice: -1 }],
  ])('a booking with %s', async (_case, changes) => {
    await expect(booking(changes)).rejects.toThrow();
  });

  it('accepts the edges: 0 seats, a free event, 1 ticket, a total of 0', async () => {
    await event({ seatsAvailable: 0, price: 0 });
    await booking({ tickets: 1, totalPrice: 0 });
  });
});
