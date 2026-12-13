import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// X6, E15: the admin's numbers. They come from the bookings, never a stored counter.

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
const PASSWORD = 'secret123';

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

// Writes a booking straight to the database, e.g. for an event that has started.
const insertBooking = async (eventId: string, tickets: number, totalPrice: number) => {
  const { id: userId } = await prisma.user.findUniqueOrThrow({
    where: { email: 'asha@example.com' },
  });
  await prisma.booking.create({ data: { userId, eventId, tickets, totalPrice } });
};

let asha: Agent;
let admin: Agent;

const book = async (eventId: string, tickets: number) =>
  (await asha.post(`/api/events/${eventId}/book`).send({ tickets }).expect(201)).body.data.id;
const cancel = (bookingId: string) => asha.post(`/api/bookings/${bookingId}/cancel`).expect(200);

const adminEvents = (query: object = {}) => admin.get('/api/admin/events').query(query).expect(200);
const onlyEvent = async () => (await adminEvents()).body.data[0];
const stats = async () => (await admin.get('/api/admin/stats').expect(200)).body.data;

const codes = (res: request.Response) => res.body.data.map((event: { code: string }) => event.code);

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  asha = await loggedInAs('asha');
  admin = await loggedInAs('admin', 'ADMIN');
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe.each(['/api/admin/events', '/api/admin/stats'])('GET %s is for admins only', (path) => {
  it('returns 401 when not logged in', async () => {
    await request(app).get(path).expect(401);
  });

  it('returns 403 for a normal user', async () => {
    const res = await asha.get(path).expect(403);

    expect(res.body.status).toBe('error');
  });
});

describe('GET /api/admin/events', () => {
  it('gives each event with its seats, sales and revenue', async () => {
    const rock = await insertEvent({ code: 'ROCK' });

    const res = await adminEvents();

    expect(res.body.data).toEqual([
      {
        id: rock.id,
        code: 'ROCK',
        name: 'Rock Night',
        venue: 'Palace Grounds',
        category: 'concert',
        startsAt: rock.startsAt.toISOString(),
        price: 50000,
        seatsAvailable: 100,
        sellingFast: false,
        description: null,
        totalSeats: 100,
        ticketsSold: 0,
        revenue: 0,
        confirmedBookings: 0,
      },
    ]);
    expect(res.body.meta).toEqual({ page: 1, pageSize: 12, total: 1, totalPages: 1 });
  });

  it('keeps the total seats after a booking, and counts the sale', async () => {
    const { id } = await insertEvent();
    await book(id, 3);
    await book(id, 2);

    expect(await onlyEvent()).toMatchObject({
      seatsAvailable: 95,
      totalSeats: 100,
      ticketsSold: 5,
      revenue: 250000,
      confirmedBookings: 2,
    });
  });

  it('keeps the total seats after a cancel, and stops counting that sale', async () => {
    const { id } = await insertEvent();
    await book(id, 3);
    const booking = await book(id, 2);
    await adminEvents(); // read before the cancel: the next read must not be old

    await cancel(booking);

    expect(await onlyEvent()).toMatchObject({
      seatsAvailable: 97,
      totalSeats: 100,
      ticketsSold: 3,
      revenue: 150000,
      confirmedBookings: 1,
    });
  });

  it('raises the total seats by the seats added', async () => {
    const { id } = await insertEvent();
    await book(id, 3);
    await adminEvents();

    await admin.post(`/api/events/${id}/add-seats`).send({ seats: 25 }).expect(200);

    expect(await onlyEvent()).toMatchObject({
      seatsAvailable: 122,
      totalSeats: 125,
      ticketsSold: 3,
    });
  });

  it('keeps what was paid when the price changes (E11)', async () => {
    const event = await insertEvent({ code: 'ROCK' });
    await book(event.id, 2);
    await admin
      .put(`/api/events/${event.id}`)
      .send({
        code: 'ROCK',
        name: event.name,
        venue: event.venue,
        category: event.category,
        startsAt: event.startsAt.toISOString(),
        price: 90000,
      })
      .expect(200);

    expect(await onlyEvent()).toMatchObject({ price: 90000, revenue: 100000 });
  });

  it('counts each event on its own', async () => {
    const rock = await insertEvent({ code: 'ROCK', startsAt: daysFromNow(10) });
    const jazz = await insertEvent({ code: 'JAZZ', price: 100, startsAt: daysFromNow(20) });
    await book(rock.id, 1);
    await book(jazz.id, 7);

    const res = await adminEvents();

    expect(res.body.data).toMatchObject([
      { code: 'ROCK', ticketsSold: 1, revenue: 50000, confirmedBookings: 1 },
      { code: 'JAZZ', ticketsSold: 7, revenue: 700, confirmedBookings: 1 },
    ]);
  });

  // Seats and sales are two sums. Read at two moments, a booking between them
  // would be counted twice or not at all.
  it('shows the same total in every reading while people are booking', async () => {
    const { id } = await insertEvent();
    const totals: number[] = [];

    await Promise.all(
      Array.from({ length: 25 }, async () => {
        await Promise.all([
          book(id, 1),
          onlyEvent().then((event) => totals.push(event.totalSeats)),
        ]);
      }),
    );

    expect(new Set(totals)).toEqual(new Set([100]));
  });

  it('lists upcoming events that are not deleted', async () => {
    await insertEvent({ code: 'LATER', startsAt: daysFromNow(20) });
    await insertEvent({ code: 'STARTED', startsAt: daysFromNow(-1) });
    await insertEvent({ code: 'DELETED', deletedAt: new Date() });
    await insertEvent({ code: 'SOONER', startsAt: daysFromNow(10) });

    expect(codes(await adminEvents())).toEqual(['SOONER', 'LATER']);
  });

  it('takes the same filters and sort as search', async () => {
    await insertEvent({ code: 'ROCK', price: 50000 });
    await insertEvent({ code: 'JAZZ', name: 'Jazz Evening', price: 80000 });
    await insertEvent({ code: 'TECH', name: 'Tech Summit', category: 'conference', price: 10 });

    expect(codes(await adminEvents({ name: 'jazz' }))).toEqual(['JAZZ']);
    expect(codes(await adminEvents({ category: 'concert', sort: 'price-desc' }))).toEqual([
      'JAZZ',
      'ROCK',
    ]);
    expect(codes(await adminEvents({ sort: 'name' }))).toEqual(['JAZZ', 'ROCK', 'TECH']);
  });

  it('is paged like the list: 12 a page', async () => {
    for (let n = 1; n <= 13; n++) {
      await insertEvent({ code: `EVENT-${n}`, startsAt: daysFromNow(n) });
    }

    const second = await adminEvents({ page: 2 });

    expect(codes(second)).toEqual(['EVENT-13']);
    expect(second.body.meta).toEqual({ page: 2, pageSize: 12, total: 13, totalPages: 2 });
  });

  it.each([{ page: 0 }, { sort: 'oldest' }, { category: 'party' }])(
    'returns 400 for %j',
    async (query) => {
      await admin.get('/api/admin/events').query(query).expect(400);
    },
  );
});

describe('GET /api/admin/stats', () => {
  it('is all zeros when there are no events', async () => {
    expect(await stats()).toEqual({
      upcomingEvents: 0,
      ticketsSold: 0,
      revenue: 0,
      averageFill: 0,
    });
  });

  // The average of each event's fill, not all tickets over all seats.
  it('adds up the upcoming events, and averages how full each one is', async () => {
    const small = await insertEvent({ seatsAvailable: 10 });
    await insertEvent({ seatsAvailable: 100 });
    await book(small.id, 5);

    expect(await stats()).toEqual({
      upcomingEvents: 2,
      ticketsSold: 5,
      revenue: 250000,
      averageFill: 0.25,
    });
  });

  it('leaves out started and deleted events, and cancelled bookings', async () => {
    const rock = await insertEvent({ seatsAvailable: 10 });
    await book(rock.id, 1);
    await cancel(await book(rock.id, 4));
    const started = await insertEvent({ startsAt: daysFromNow(-1) });
    await insertBooking(started.id, 7, 350000);
    const deleted = await insertEvent({ deletedAt: new Date() });
    await insertBooking(deleted.id, 7, 350000);

    expect(await stats()).toEqual({
      upcomingEvents: 1,
      ticketsSold: 1,
      revenue: 50000,
      averageFill: 0.1,
    });
  });

  it('is right at once after a booking, a cancel and add-seats', async () => {
    const { id } = await insertEvent({ seatsAvailable: 10 });
    expect(await stats()).toMatchObject({ ticketsSold: 0, averageFill: 0 });

    const booking = await book(id, 5);
    expect(await stats()).toMatchObject({ ticketsSold: 5, revenue: 250000, averageFill: 0.5 });

    await admin.post(`/api/events/${id}/add-seats`).send({ seats: 10 }).expect(200);
    expect(await stats()).toMatchObject({ ticketsSold: 5, averageFill: 0.25 });

    await cancel(booking);
    expect(await stats()).toMatchObject({ ticketsSold: 0, revenue: 0, averageFill: 0 });
  });

  // Only a row written by hand can have no seats at all (E5): still a number.
  it('counts an event with no seats at all as empty, not NaN', async () => {
    await insertEvent({ seatsAvailable: 0 });

    expect(await stats()).toMatchObject({ upcomingEvents: 1, averageFill: 0 });
  });
});
