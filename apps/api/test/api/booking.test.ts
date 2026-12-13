import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
const PASSWORD = 'secret123';

// Registers, activates and logs in.
const loggedInAs = async (name: string, role: 'USER' | 'ADMIN' = 'USER') => {
  const email = `${name}@example.com`;
  await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: PASSWORD, confirmPassword: PASSWORD })
    .expect(201);
  await prisma.user.update({ where: { email }, data: { role, verified: true } });
  return logIn(email);
};

// `on` lets a test log in to another copy of the app.
const logIn = async (email: string, on = app) => {
  const agent = request.agent(on);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return agent;
};

// 30 days away, 100 seats at ₹500 (50000 paise).
const insertEvent = (changes: object = {}) =>
  prisma.event.create({
    data: {
      code: `EVENT-${Math.random().toString(36).slice(2, 8)}`,
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: daysFromNow(30),
      price: 50000,
      seatsAvailable: 100,
      ...changes,
    },
  });

// The PDF's path: the event in the URL, only the ticket count in the body.
const book = (agent: Agent, eventId: string, tickets: number, key?: string) => {
  const req = agent.post(`/api/events/${eventId}/book`);
  if (key !== undefined) void req.set('Idempotency-Key', key);
  return req.send({ tickets });
};

const myBookings = (agent: Agent) => agent.get('/api/bookings/me');

const cancel = (agent: Agent, bookingId: string) => agent.post(`/api/bookings/${bookingId}/cancel`);

const seatsLeft = async (eventId: string) =>
  (await prisma.event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;

const userId = async (name: string) =>
  (await prisma.user.findUniqueOrThrow({ where: { email: `${name}@example.com` } })).id;

let asha: Agent;
let ravi: Agent;
let admin: Agent;

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  asha = await loggedInAs('asha');
  ravi = await loggedInAs('ravi');
  admin = await loggedInAs('admin', 'ADMIN');
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.$disconnect();
});

describe('bookings need a login', () => {
  it.each([
    ['get', '/api/bookings/me'],
    ['post', '/api/events/some-id/book'],
    ['post', '/api/bookings/some-id/cancel'],
  ] as const)('%s %s returns 401 when not logged in', async (method, path) => {
    await request(app)[method](path).expect(401);
  });
});

describe('the paths are the ones the brief names', () => {
  it('no longer answers the old ones', async () => {
    const event = await insertEvent();

    await asha.post('/api/bookings').send({ eventId: event.id, tickets: 1 }).expect(404);
    await asha.get('/api/bookings').expect(404);

    expect(await seatsLeft(event.id)).toBe(100);
  });

  it('books the event in the URL, whatever the body says', async () => {
    const event = await insertEvent();
    const other = await insertEvent();

    const res = await asha
      .post(`/api/events/${event.id}/book`)
      .send({ eventId: other.id, tickets: 1 })
      .expect(201);

    expect(res.body.data.event.id).toBe(event.id);
    expect(await seatsLeft(other.id)).toBe(100);
  });
});

describe('POST /api/events/:id/book', () => {
  it('returns 201 with the booking and takes the seats (B1, B6)', async () => {
    const event = await insertEvent();

    const res = await book(asha, event.id, 2).expect(201);

    expect(res.body.data).toMatchObject({
      tickets: 2,
      totalPrice: 100000,
      status: 'CONFIRMED',
      event: { id: event.id, code: event.code, name: 'Rock Night', venue: 'Palace Grounds' },
    });
    expect(new Date(res.body.data.bookedAt).toISOString()).toBe(res.body.data.bookedAt);
    expect(await seatsLeft(event.id)).toBe(98);
  });

  it.each([0, 8, 1.5])('returns 400 for %s tickets and keeps the seats (B1)', async (tickets) => {
    const event = await insertEvent();

    const res = await book(asha, event.id, tickets).expect(400);

    expect(res.body.errors).toEqual([
      { field: 'tickets', message: 'Choose a whole number of tickets from 1 to 7' },
    ]);
    expect(await seatsLeft(event.id)).toBe(100);
  });

  it('returns 409, not 500, when the total is more than the database can hold', async () => {
    // Older rows may predate the price limit: 7 × ₹2 crore does not fit.
    const event = await insertEvent({ price: 2_000_000_000 });

    const res = await book(asha, event.id, 7).expect(409);

    expect(res.body.errors[0].message).toBe('This booking costs more than we can take at once');
    expect(await seatsLeft(event.id)).toBe(100);
    expect(await prisma.booking.count()).toBe(0);
  });

  it('returns 409 for more tickets than the seats left, and keeps the seats (B1)', async () => {
    const event = await insertEvent({ seatsAvailable: 2 });

    const res = await book(asha, event.id, 3).expect(409);

    expect(res.body.errors[0].message).toBe('Not enough seats left');
    expect(await seatsLeft(event.id)).toBe(2);
  });

  it('lets the same user book the same event again (B2)', async () => {
    const event = await insertEvent();

    await book(asha, event.id, 2).expect(201);
    await book(asha, event.id, 2).expect(201);

    expect(await prisma.booking.count()).toBe(2);
    expect(await seatsLeft(event.id)).toBe(96);
  });

  it('lets admins book too (B3)', async () => {
    const event = await insertEvent();

    await book(admin, event.id, 1).expect(201);
  });

  it('returns 409 for an event that has started (B4)', async () => {
    const event = await insertEvent({ startsAt: daysFromNow(-1) });

    await book(asha, event.id, 1).expect(409);
  });

  it('returns 404 for a deleted event', async () => {
    const event = await insertEvent({ deletedAt: new Date() });

    await book(asha, event.id, 1).expect(404);
  });

  it('returns 404 for an event that does not exist', async () => {
    await book(asha, 'missing-id', 1).expect(404);
  });
});

// A client may send an Idempotency-Key header. Sending the same request again
// with it (a retry after no reply, a double click) returns the first booking
// instead of making another one. Without the header, every request books.
describe('Idempotency-Key', () => {
  it('returns the first booking for a repeat, and takes the seats once', async () => {
    const event = await insertEvent();

    const first = await book(asha, event.id, 2, 'key-1').expect(201);
    const again = await book(asha, event.id, 2, 'key-1').expect(200);

    expect(again.body.data).toEqual(first.body.data);
    expect(await seatsLeft(event.id)).toBe(98);
    expect(await prisma.booking.count()).toBe(1);
  });

  it.each([
    ['another ticket count', 3, false],
    ['another event', 2, true],
  ])('refuses the same key with %s, and books nothing', async (_case, tickets, otherEvent) => {
    const event = await insertEvent();
    const other = await insertEvent();
    await book(asha, event.id, 2, 'key-1').expect(201);

    const res = await book(asha, otherEvent ? other.id : event.id, tickets, 'key-1').expect(422);

    expect(res.body.errors[0]).toEqual({
      message: 'This Idempotency-Key was already used for a different booking',
      code: 'IdempotencyKeyReused',
    });
    expect(await seatsLeft(event.id)).toBe(98);
    expect(await seatsLeft(other.id)).toBe(100);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('belongs to one user: the same key from someone else is their own booking', async () => {
    const event = await insertEvent();

    await book(asha, event.id, 2, 'key-1').expect(201);
    await book(ravi, event.id, 2, 'key-1').expect(201);

    expect(await seatsLeft(event.id)).toBe(96);
  });

  it('is not used up by a refused booking: the retry can still book', async () => {
    const event = await insertEvent({ seatsAvailable: 1 });
    await book(asha, event.id, 2, 'key-1').expect(409);
    await prisma.event.update({ where: { id: event.id }, data: { seatsAvailable: 5 } });

    await book(asha, event.id, 2, 'key-1').expect(201);

    expect(await seatsLeft(event.id)).toBe(3);
  });

  it.each([
    ['empty', ''],
    ['too long', 'k'.repeat(256)],
    ['with spaces', 'my key'],
  ])('returns 400 for a key that is %s, and books nothing', async (_case, key) => {
    const event = await insertEvent();

    const res = await book(asha, event.id, 1, key).expect(400);

    expect(res.body.errors).toEqual([
      {
        field: 'Idempotency-Key',
        message: 'Idempotency-Key must be 1 to 255 visible characters, with no spaces',
      },
    ]);
    expect(await seatsLeft(event.id)).toBe(100);
  });

  it('makes one booking when the same key arrives several times at once', async () => {
    const event = await insertEvent();

    const results = await Promise.all(
      Array.from({ length: 5 }, () => book(asha, event.id, 2, 'key-1')),
    );

    expect(results.map((res) => res.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(results.map((res) => res.body.data.id)).size).toBe(1);
    expect(await seatsLeft(event.id)).toBe(98);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('relies on the database, not on an earlier lookup of the key', async () => {
    // This app never finds the key beforehand, like two requests that both
    // looked before either had saved. Only the database can stop the second.
    const racingApp = createApp({
      ...deps,
      bookings: { ...deps.bookings, findByIdempotencyKey: async () => null },
    });
    const racingAsha = await logIn('asha@example.com', racingApp);
    const event = await insertEvent();
    const first = await book(asha, event.id, 2, 'key-1').expect(201);

    const again = await book(racingAsha, event.id, 2, 'key-1').expect(200);

    expect(again.body.data.id).toBe(first.body.data.id);
    expect(await seatsLeft(event.id)).toBe(98);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('still refuses another ticket count when the earlier lookup misses', async () => {
    const racingApp = createApp({
      ...deps,
      bookings: { ...deps.bookings, findByIdempotencyKey: async () => null },
    });
    const racingAsha = await logIn('asha@example.com', racingApp);
    const event = await insertEvent();
    await book(asha, event.id, 2, 'key-1').expect(201);

    await book(racingAsha, event.id, 3, 'key-1').expect(422);

    expect(await seatsLeft(event.id)).toBe(98);
  });
});

describe('two people booking the last seats at the same time (B5)', () => {
  it('lets only one of them have the seats', async () => {
    const event = await insertEvent({ seatsAvailable: 2 });

    const results = await Promise.all([book(asha, event.id, 2), book(ravi, event.id, 2)]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await seatsLeft(event.id)).toBe(0);
    expect(await prisma.booking.count()).toBe(1);
  });

  it('never sells more seats than there are, even many at once', async () => {
    const event = await insertEvent({ seatsAvailable: 3 });

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, n) => book(n % 2 ? asha : ravi, event.id, 1)),
    );

    expect(results.filter((res) => res.status === 201)).toHaveLength(3);
    expect(await seatsLeft(event.id)).toBe(0);
    expect(await prisma.booking.count()).toBe(3);
  });

  it('relies on the database, not on an earlier check of the seats', async () => {
    // Real requests may not overlap in time. This app always reads the event
    // as having plenty of seats, like a request that read it just before
    // another one took the last seats. Only the database update can stop it.
    const racingApp = createApp({
      ...deps,
      events: {
        ...deps.events,
        findById: async (id) => {
          const event = await deps.events.findById(id);
          return event && { ...event, seatsAvailable: 100 };
        },
      },
    });
    const racingAsha = await logIn('asha@example.com', racingApp);
    const event = await insertEvent({ seatsAvailable: 1 });

    const res = await book(racingAsha, event.id, 2).expect(409);

    expect(res.body.errors[0].message).toBe('Not enough seats left');
    expect(await seatsLeft(event.id)).toBe(1);
    expect(await prisma.booking.count()).toBe(0);
  });
});

describe('POST /api/bookings/:id/cancel', () => {
  it('cancels the booking and gives the seats back (B7)', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);

    const res = await cancel(asha, body.data.id).expect(200);

    expect(res.body.data).toMatchObject({ id: body.data.id, status: 'CANCELLED' });
    expect(await seatsLeft(event.id)).toBe(100);
  });

  it("returns 403 for someone else's booking (B7)", async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);

    await cancel(ravi, body.data.id).expect(403);

    expect(await seatsLeft(event.id)).toBe(96);
  });

  it('returns 409 the second time (B7)', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);
    await cancel(asha, body.data.id).expect(200);

    const res = await cancel(asha, body.data.id).expect(409);

    expect(res.body.errors[0].message).toBe('Booking is already cancelled');
    expect(await seatsLeft(event.id)).toBe(100);
  });

  it('returns 409 once the event has started (B7)', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: daysFromNow(-1) } });

    await cancel(asha, body.data.id).expect(409);

    expect(await seatsLeft(event.id)).toBe(96);
  });

  it('returns 404 for a booking that does not exist', async () => {
    await cancel(asha, 'missing-id').expect(404);
  });
});

describe('cancelling twice at the same time (B8)', () => {
  it('cancels once and gives the seats back once', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);

    const results = await Promise.all([1, 2, 3].map(() => cancel(asha, body.data.id)));

    expect(results.map((res) => res.status).sort()).toEqual([200, 409, 409]);
    expect(await seatsLeft(event.id)).toBe(100);
  });

  it('relies on the database, not on an earlier check of the status', async () => {
    // This app always reads the booking as still confirmed, like a request
    // that read it just before another one cancelled it.
    const racingApp = createApp({
      ...deps,
      bookings: {
        ...deps.bookings,
        findById: async (id) => {
          const booking = await deps.bookings.findById(id);
          return booking && { ...booking, status: 'CONFIRMED', cancelledAt: null };
        },
      },
    });
    const racingAsha = await logIn('asha@example.com', racingApp);
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 4).expect(201);

    await cancel(racingAsha, body.data.id).expect(200);
    const res = await cancel(racingAsha, body.data.id).expect(409);

    expect(res.body.errors[0].message).toBe('Booking is already cancelled');
    expect(await seatsLeft(event.id)).toBe(100);
  });
});

describe('GET /api/bookings/me (B9)', () => {
  beforeEach(async () => {
    const upcoming = await insertEvent({ startsAt: daysFromNow(10) });
    const started = await insertEvent({ startsAt: daysFromNow(-1) });
    const ashaId = await userId('asha');
    const insert = (
      eventId: string,
      tickets: number,
      bookedDaysAgo: number,
      status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED',
      owner = ashaId,
    ) =>
      prisma.booking.create({
        data: {
          userId: owner,
          eventId,
          tickets,
          totalPrice: tickets * 50000,
          status,
          bookedAt: daysFromNow(-bookedDaysAgo),
        },
      });

    // The number of tickets tells the bookings apart.
    await insert(upcoming.id, 1, 3);
    await insert(started.id, 2, 5);
    await insert(upcoming.id, 3, 1, 'CANCELLED');
    await insert(upcoming.id, 4, 2);
    await insert(upcoming.id, 5, 1, 'CONFIRMED', await userId('ravi'));
  });

  const tickets = (res: request.Response) =>
    res.body.data.map((booking: { tickets: number }) => booking.tickets);

  it.each([
    ['no tab: every booking', {}, [3, 4, 1, 2]],
    ['all', { tab: 'all' }, [3, 4, 1, 2]],
    ['upcoming: confirmed, event not started', { tab: 'upcoming' }, [4, 1]],
    ['past: confirmed, event started', { tab: 'past' }, [2]],
    ['cancelled', { tab: 'cancelled' }, [3]],
  ])("shows the user's own bookings, newest first, for %s", async (_case, query, expected) => {
    const res = await asha.get('/api/bookings/me').query(query).expect(200);

    expect(tickets(res)).toEqual(expected);
    // B10: paged like the events.
    expect(res.body.meta).toEqual({
      page: 1,
      pageSize: 10,
      total: expected.length,
      totalPages: 1,
    });
  });

  it('includes the event details', async () => {
    const res = await asha.get('/api/bookings/me').query({ tab: 'past' }).expect(200);

    expect(res.body.data[0].event).toMatchObject({ name: 'Rock Night', venue: 'Palace Grounds' });
  });

  it('returns 400 for an unknown tab', async () => {
    await asha.get('/api/bookings/me').query({ tab: 'old' }).expect(400);
  });
});

describe('deleting an event (E8)', () => {
  it('cancels its bookings, and users still see them as cancelled', async () => {
    const event = await insertEvent();
    const { body } = await book(asha, event.id, 2).expect(201);

    await admin.delete(`/api/events/${event.id}`).expect(200);

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: body.data.id } });
    expect(booking.status).toBe('CANCELLED');
    const upcoming = await asha.get('/api/bookings/me').query({ tab: 'upcoming' }).expect(200);
    expect(upcoming.body.data).toEqual([]);
    const cancelled = await asha.get('/api/bookings/me').query({ tab: 'cancelled' }).expect(200);
    expect(cancelled.body.data).toHaveLength(1);
    expect(cancelled.body.data[0].event.name).toBe('Rock Night');
  });

  it('leaves the bookings of other events alone', async () => {
    const deleted = await insertEvent();
    const kept = await insertEvent();
    const { body } = await book(asha, kept.id, 2).expect(201);

    await admin.delete(`/api/events/${deleted.id}`).expect(200);

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: body.data.id } });
    expect(booking.status).toBe('CONFIRMED');
  });
});

describe('changing the price (E11)', () => {
  it('keeps the total of existing bookings, and new bookings use the new price', async () => {
    const event = await insertEvent();
    await book(asha, event.id, 2).expect(201);

    await admin
      .put(`/api/events/${event.id}`)
      .send({
        code: event.code,
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: event.startsAt.toISOString(),
        price: 90000,
      })
      .expect(200);
    const later = await book(asha, event.id, 2).expect(201);

    const res = await myBookings(asha).expect(200);
    const totals = res.body.data.map((booking: { totalPrice: number }) => booking.totalPrice);
    expect(totals.sort((a: number, b: number) => a - b)).toEqual([100000, 180000]);
    expect(later.body.data.totalPrice).toBe(180000);
  });
});
