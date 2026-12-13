import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// X9, E18: admins can list the events that have started. They can't change them.

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
const PASSWORD = 'secret123';

let admin: Agent;
let adminId: string;

const insert = (code: string, days: number, changes: object = {}) =>
  prisma.event.create({
    data: {
      code,
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: daysFromNow(days),
      price: 50000,
      seatsAvailable: 100,
      ...changes,
    },
  });

const book = (eventId: string, tickets: number, status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED') =>
  prisma.booking.create({
    data: { userId: adminId, eventId, tickets, totalPrice: tickets * 50000, status },
  });

const past = (query: object = {}) =>
  admin.get('/api/admin/events').query({ when: 'past', ...query });
const codes = (res: request.Response) => res.body.data.map((event: { code: string }) => event.code);

const clear = async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

beforeEach(async () => {
  await clear();
  const email = 'admin@example.com';
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'Admin', email, password: PASSWORD, confirmPassword: PASSWORD })
    .expect(201);
  const user = await prisma.user.update({
    where: { email },
    data: { role: 'ADMIN', verified: true },
  });
  adminId = user.id;
  admin = request.agent(app);
  await admin.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
});

afterAll(async () => {
  await clear();
  await prisma.$disconnect();
});

describe('GET /api/admin/events?when=past', () => {
  beforeEach(async () => {
    await insert('OLDER', -20, { price: 100 });
    await insert('NEWER', -2, { name: 'Jazz Evening', price: 300 });
    await insert('MIDDLE', -10, { price: 200 });
    await insert('SOON', 5);
    await insert('LATER', 9);
    await insert('DELETED', -5, { deletedAt: new Date() });
  });

  it('lists the started events that are not deleted, latest first', async () => {
    const res = await past().expect(200);

    expect(codes(res)).toEqual(['NEWER', 'MIDDLE', 'OLDER']);
    expect(res.body.meta).toEqual({ page: 1, pageSize: 12, total: 3, totalPages: 1 });
  });

  it.each([{}, { when: 'upcoming' }])('still lists the upcoming ones for %j', async (query) => {
    const res = await admin.get('/api/admin/events').query(query).expect(200);

    expect(codes(res)).toEqual(['SOON', 'LATER']);
  });

  it('takes the same filters and sort', async () => {
    expect(codes(await past({ name: 'jazz' }).expect(200))).toEqual(['NEWER']);
    expect(codes(await past({ sort: 'price-asc' }).expect(200))).toEqual([
      'OLDER',
      'MIDDLE',
      'NEWER',
    ]);
  });

  // `to` may reach into the future: the view still ends now.
  it('keeps inside the past whatever dates are asked for', async () => {
    const from = daysFromNow(-12).toISOString();
    const to = daysFromNow(30).toISOString();

    expect(codes(await past({ from, to }).expect(200))).toEqual(['NEWER', 'MIDDLE']);
    expect(codes(await past({ to: daysFromNow(-15).toISOString() }).expect(200))).toEqual([
      'OLDER',
    ]);
  });

  it('gives each event its sales', async () => {
    const { id } = await prisma.event.findUniqueOrThrow({ where: { code: 'NEWER' } });
    await book(id, 3);
    await book(id, 2, 'CANCELLED');

    const [newer] = (await past().expect(200)).body.data;

    expect(newer).toMatchObject({
      ticketsSold: 3,
      revenue: 150000,
      confirmedBookings: 1,
      totalSeats: 103,
    });
  });

  it('is paged, 12 a page, latest first', async () => {
    for (let n = 1; n <= 11; n++) await insert(`EVENT-${n}`, -30 - n);

    const second = await past({ page: 2 }).expect(200);

    expect(codes(second)).toEqual(['EVENT-10', 'EVENT-11']);
    expect(second.body.meta).toEqual({ page: 2, pageSize: 12, total: 14, totalPages: 2 });
  });
});

describe('GET /api/admin/stats?when=past', () => {
  it('adds up the past events only', async () => {
    const small = await insert('SMALL', -3, { seatsAvailable: 5 });
    await insert('EMPTY', -4);
    const upcoming = await insert('SOON', 5);
    const deleted = await insert('DELETED', -5, { deletedAt: new Date() });
    await book(small.id, 5);
    await book(small.id, 7, 'CANCELLED');
    await book(upcoming.id, 2);
    await book(deleted.id, 2);

    const res = await admin.get('/api/admin/stats').query({ when: 'past' }).expect(200);

    expect(res.body.data).toEqual({
      upcomingEvents: 2, // the number of events added up
      ticketsSold: 5,
      revenue: 250000,
      averageFill: 0.25,
    });
  });
});

describe('when', () => {
  it.each(['/api/admin/events', '/api/admin/stats'])(
    'must be upcoming or past on %s',
    async (path) => {
      const res = await admin.get(path).query({ when: 'yesterday' }).expect(400);

      expect(res.body.errors).toContainEqual(
        expect.objectContaining({ field: 'when', message: 'Choose upcoming or past' }),
      );
    },
  );

  // E9: the public list stays upcoming only.
  it.each(['/api/events', '/api/events/search'])('is ignored by %s', async (path) => {
    await insert('OLDER', -20);
    await insert('SOON', 5);

    const res = await request(app).get(path).query({ when: 'past' }).expect(200);

    expect(codes(res)).toEqual(['SOON']);
  });
});

describe('a started event', () => {
  it('cannot be edited, given seats or deleted (E7)', async () => {
    const event = await insert('OLDER', -1);
    const details = {
      code: 'OLDER',
      name: 'Changed',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: daysFromNow(10).toISOString(),
      price: 1,
    };

    await admin.put(`/api/events/${event.id}`).send(details).expect(409);
    await admin.post(`/api/events/${event.id}/add-seats`).send({ seats: 1 }).expect(409);
    await admin.delete(`/api/events/${event.id}`).expect(409);

    expect(await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).toEqual(event);
  });
});
