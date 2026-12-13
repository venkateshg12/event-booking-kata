import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { createOutboxSignal } from '../../src/jobs/outbox/signal.js';
import { prismaBookingRepository } from '../../src/repositories/booking.repository.js';
import { prismaEventRepository } from '../../src/repositories/event.repository.js';

// backend/background-jobs §3 (J1): each change that owes an email writes an outbox row
// in its own transaction, so the email request exists exactly when the
// change does. Then it wakes the relay, after the commit.
const PASSWORD = 'secret123';
const DAY_MS = 24 * 60 * 60 * 1000;

const signal = createOutboxSignal();
// Each wake-up counts the rows another connection can see: they are already
// committed when the relay is woken.
let wakeups: Promise<{ rows: number }>[] = [];
signal.onNotify(() => {
  wakeups.push(prisma.outboxMessage.count().then((rows) => ({ rows })));
});
const wakes = () => Promise.all(wakeups);

const deps = {
  ...createDeps(),
  mailer: { send: async () => {} },
  bookings: prismaBookingRepository(prisma, signal),
  events: prismaEventRepository(prisma, signal),
};
const app = createApp(deps);
type Agent = ReturnType<typeof request.agent>;

const loggedInAs = async (name: string, role: 'USER' | 'ADMIN' = 'USER') => {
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

const insertEvent = (changes: object = {}) =>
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

const book = (agent: Agent, eventId: string, tickets: number, key?: string) => {
  const req = agent.post(`/api/events/${eventId}/book`);
  if (key !== undefined) void req.set('Idempotency-Key', key);
  return req.send({ tickets });
};

const rows = () =>
  prisma.outboxMessage
    .findMany({ orderBy: { createdAt: 'asc' } })
    .then((found) =>
      found.map(({ type, payload, status, attempts }) => ({ type, payload, status, attempts })),
    );

let asha: Agent;
let admin: Agent;

beforeEach(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  asha = await loggedInAs('asha');
  admin = await loggedInAs('admin', 'ADMIN');
  wakeups = [];
});

afterAll(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('booking', () => {
  it('writes one booking.confirmed row holding only the booking id', async () => {
    const event = await insertEvent();

    const res = await book(asha, event.id, 2).expect(201);

    expect(await rows()).toEqual([
      {
        type: 'booking.confirmed',
        payload: { bookingId: res.body.data.id },
        status: 'PENDING',
        attempts: 0,
      },
    ]);
  });

  it('wakes the relay once, after the row is committed', async () => {
    const event = await insertEvent();

    await book(asha, event.id, 1).expect(201);

    expect(await wakes()).toEqual([{ rows: 1 }]);
  });

  it.each([
    ['there are not enough seats', { seatsAvailable: 1 }, 409],
    ['the event has started', { startsAt: new Date(Date.now() - DAY_MS) }, 409],
    ['the event was deleted', { deletedAt: new Date() }, 404],
  ])('writes no row, and wakes nothing, when %s', async (_case, changes, status) => {
    const event = await insertEvent(changes);

    await book(asha, event.id, 2).expect(status);

    expect(await rows()).toEqual([]);
    expect(await prisma.booking.count()).toBe(0); // rolled back together
    expect(await wakes()).toEqual([]);
  });

  it('writes no second row for a repeated Idempotency-Key', async () => {
    const event = await insertEvent();

    await book(asha, event.id, 2, 'key-1').expect(201);
    await book(asha, event.id, 2, 'key-1').expect(200);

    expect(await rows()).toHaveLength(1);
  });
});

describe('cancelling', () => {
  it('writes one booking.cancelled row, and none for a second cancel', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 2).expect(201);
    await prisma.outboxMessage.deleteMany();
    wakeups = [];

    await asha.post(`/api/bookings/${body.data.id}/cancel`).expect(200);
    await asha.post(`/api/bookings/${body.data.id}/cancel`);

    expect(await rows()).toEqual([
      {
        type: 'booking.cancelled',
        payload: { bookingId: body.data.id },
        status: 'PENDING',
        attempts: 0,
      },
    ]);
    expect(await wakes()).toEqual([{ rows: 1 }]);
  });
});

describe('deleting an event', () => {
  it('writes one event.cancelled row for all the bookings it cancelled', async () => {
    const event = await insertEvent();
    const ravi = await loggedInAs('ravi');
    await book(asha, event.id, 2).expect(201);
    await book(asha, event.id, 1).expect(201);
    await book(ravi, event.id, 3).expect(201);
    await prisma.outboxMessage.deleteMany();
    wakeups = [];

    await admin.delete(`/api/events/${event.id}`).expect(200);

    expect(await rows()).toEqual([
      { type: 'event.cancelled', payload: { eventId: event.id }, status: 'PENDING', attempts: 0 },
    ]);
    expect(await wakes()).toEqual([{ rows: 1 }]);
  });

  it('writes no row when the event had no confirmed bookings', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 2).expect(201);
    await asha.post(`/api/bookings/${body.data.id}/cancel`).expect(200);
    await prisma.outboxMessage.deleteMany();
    wakeups = [];

    await admin.delete(`/api/events/${event.id}`).expect(200);

    expect(await rows()).toEqual([]);
    expect(await wakes()).toEqual([]);
  });

  it('writes no row when the delete is refused', async () => {
    const event = await insertEvent({ startsAt: new Date(Date.now() - DAY_MS) });

    await admin.delete(`/api/events/${event.id}`).expect(409);

    expect(await rows()).toEqual([]);
  });
});
