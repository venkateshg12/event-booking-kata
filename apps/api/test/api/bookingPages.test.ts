import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// B10: My Bookings, 10 a page, newest first.

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'secret123';

let asha: Agent;
let ashaId: string;
let eventId: string;

const clear = async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

// Booking number n was made n minutes ago, so 1 is the newest. The id tells
// them apart, as tickets only go up to 7.
const insert = (count: number, changes: (n: number) => object = () => ({})) =>
  prisma.booking.createMany({
    data: Array.from({ length: count }, (_, index) => ({
      id: `booking-${String(index + 1).padStart(2, '0')}`,
      userId: ashaId,
      eventId,
      tickets: 1,
      totalPrice: 50000,
      bookedAt: new Date(Date.now() - (index + 1) * 60_000),
      ...changes(index + 1),
    })),
  });

const mine = (query: object = {}) => asha.get('/api/bookings/me').query(query).expect(200);
const numbers = (res: request.Response) =>
  res.body.data.map((booking: { id: string }) => Number(booking.id.slice('booking-'.length)));
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

beforeEach(async () => {
  await clear();
  const email = 'asha@example.com';
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'Asha', email, password: PASSWORD, confirmPassword: PASSWORD })
    .expect(201);
  ashaId = (await prisma.user.update({ where: { email }, data: { verified: true } })).id;
  asha = request.agent(app);
  await asha.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  eventId = (
    await prisma.event.create({
      data: {
        code: 'ROCK-2027',
        name: 'Rock Night',
        venue: 'Palace Grounds',
        category: 'concert',
        startsAt: new Date(Date.now() + 30 * DAY_MS),
        price: 50000,
        seatsAvailable: 100,
      },
    })
  ).id;
});

afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

describe('GET /api/bookings/me in pages', () => {
  it.each([
    [undefined, range(1, 10)],
    [1, range(1, 10)],
    [2, range(11, 20)],
    [3, range(21, 23)],
    [4, []],
  ])('gives page %s, newest first, with the meta', async (page, expected) => {
    await insert(23);

    const res = await mine(page === undefined ? {} : { page });

    expect(numbers(res)).toEqual(expected);
    expect(res.body.meta).toEqual({ page: page ?? 1, pageSize: 10, total: 23, totalPages: 3 });
  });

  it('counts only the bookings of the tab', async () => {
    await insert(23, (n) => (n > 12 ? { status: 'CANCELLED', cancelledAt: new Date() } : {}));

    const res = await mine({ tab: 'cancelled', page: 2 });

    expect(numbers(res)).toEqual([23]);
    expect(res.body.meta).toEqual({ page: 2, pageSize: 10, total: 11, totalPages: 2 });
  });

  // Made at the same moment, they still have one order.
  it('never gives a booking on two pages when times are equal', async () => {
    const at = new Date();
    await insert(23, () => ({ bookedAt: at }));

    const all = [];
    for (const page of [1, 2, 3]) all.push(...numbers(await mine({ page })));

    expect(all).toHaveLength(23);
    expect(new Set(all).size).toBe(23);
  });

  it('gives each booking once, in the pages read after a cancel', async () => {
    await insert(12);
    await asha.post('/api/bookings/booking-03/cancel').expect(200);

    const first = await mine({ tab: 'upcoming' });
    const second = await mine({ tab: 'upcoming', page: 2 });

    expect([...numbers(first), ...numbers(second)]).toEqual([1, 2, ...range(4, 12)]);
    expect(second.body.meta).toEqual({ page: 2, pageSize: 10, total: 11, totalPages: 2 });
  });

  it.each(['0', '-1', 'two', '1.5'])('refuses page %s with 400 on the field', async (page) => {
    const res = await asha.get('/api/bookings/me').query({ page }).expect(400);

    expect(res.body.errors[0].field).toBe('page');
  });
});
