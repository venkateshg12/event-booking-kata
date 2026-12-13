import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// X7, E16: `sellingFast` on every event reply, never the sales numbers.

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = 'secret123';

const loggedInAs = async (name: string, role: 'USER' | 'ADMIN') => {
  const email = `${name}@example.com`;
  await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: PASSWORD, confirmPassword: PASSWORD })
    .expect(201);
  await prisma.user.update({ where: { email }, data: { role, verified: true } });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return agent;
};

let asha: Agent;
let admin: Agent;

const details = (changes: object = {}) => ({
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert' as const,
  startsAt: new Date(Date.now() + 30 * DAY_MS),
  price: 50000,
  ...changes,
});

// An event with `available` seats left and `sold` tickets already booked.
const insert = async (available: number, sold: number, status = 'CONFIRMED' as const) => {
  const event = await prisma.event.create({
    data: { ...details(), seatsAvailable: available },
  });
  if (sold > 0) await insertBooking(event.id, sold, status);
  return event;
};

const insertBooking = async (
  eventId: string,
  tickets: number,
  status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED',
) => {
  const { id: userId } = await prisma.user.findUniqueOrThrow({
    where: { email: 'asha@example.com' },
  });
  await prisma.booking.create({
    data: { userId, eventId, tickets, totalPrice: tickets * 50000, status },
  });
};

const listed = async () => (await request(app).get('/api/events').expect(200)).body.data[0];
const searched = async () =>
  (await request(app).get('/api/events/search').query({ venue: 'Palace' }).expect(200)).body
    .data[0];
const opened = async (id: string) =>
  (await request(app).get(`/api/events/${id}`).expect(200)).body.data;
const adminRow = async () => (await admin.get('/api/admin/events').expect(200)).body.data[0];

const clear = async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

beforeEach(async () => {
  await clear();
  asha = await loggedInAs('asha', 'USER');
  admin = await loggedInAs('admin', 'ADMIN');
});

afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

describe('sellingFast', () => {
  it.each([
    ['true at exactly 70%', 30, 70, true],
    ['false just under it', 31, 69, false],
    ['false when sold out', 0, 100, false],
    ['false with nothing sold', 100, 0, false],
  ])('is %s, in the list, a search, the event page and the admin table', async (...row) => {
    const [, available, sold, expected] = row;
    const { id } = await insert(available, sold);

    for (const event of [await listed(), await searched(), await opened(id), await adminRow()]) {
      expect(event.sellingFast).toBe(expected);
    }
  });

  it('does not count cancelled bookings', async () => {
    const { id } = await insert(30, 0);
    await insertBooking(id, 70, 'CANCELLED');

    expect((await opened(id)).sellingFast).toBe(false);
  });

  it('turns on with the booking that reaches 70%, and off again with its cancel', async () => {
    const { id } = await insert(10, 0);
    const book = async (tickets: number) =>
      (await asha.post(`/api/events/${id}/book`).send({ tickets }).expect(201)).body.data.id;

    await book(6);
    expect((await listed()).sellingFast).toBe(false);

    const last = await book(1);
    expect((await listed()).sellingFast).toBe(true);
    expect((await opened(id)).sellingFast).toBe(true);

    await asha.post(`/api/bookings/${last}/cancel`).expect(200);
    expect((await listed()).sellingFast).toBe(false);
    expect((await opened(id)).sellingFast).toBe(false);
  });

  it('gives no sales numbers away', async () => {
    const { id } = await insert(30, 70);

    for (const event of [await listed(), await searched(), await opened(id)]) {
      expect(event).not.toHaveProperty('ticketsSold');
      expect(event).not.toHaveProperty('totalSeats');
    }
  });
});

describe('sellingFast in the replies to changes', () => {
  it('is false for a new event', async () => {
    const res = await admin
      .post('/api/events')
      .send({ ...details(), seatsAvailable: 100 })
      .expect(201);

    expect(res.body.data.sellingFast).toBe(false);
  });

  it('is kept by an edit', async () => {
    const { id } = await insert(30, 70);

    const res = await admin
      .put(`/api/events/${id}`)
      .send(details({ name: 'Rock Morning' }))
      .expect(200);

    expect(res.body.data.sellingFast).toBe(true);
  });

  it('turns off when added seats take the sales under 70%', async () => {
    const { id } = await insert(30, 70);

    const res = await admin.post(`/api/events/${id}/add-seats`).send({ seats: 1 }).expect(200);

    expect(res.body.data).toMatchObject({ seatsAvailable: 31, sellingFast: false });
  });
});
