import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// A silent mailer, so tests don't print emails.
const deps = { ...createDeps(), mailer: { send: async () => {} } };
const app = createApp(deps);

const DAY_MS = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

type EventInput = {
  code: string;
  name: string;
  venue: string;
  category: 'concert' | 'conference' | 'sports' | 'theatre';
  startsAt: string;
  price: number;
  seatsAvailable: number;
};

const newEvent = (changes: Partial<EventInput> = {}): EventInput => ({
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: inDays(30),
  price: 50000,
  seatsAvailable: 100,
  ...changes,
});

// Writes straight to the database, so tests can make events that already started.
const insert = (changes: Partial<EventInput> & { deletedAt?: Date } = {}) =>
  prisma.event.create({ data: { ...newEvent(), ...changes } });

const loggedInAs = async (role: 'USER' | 'ADMIN') => {
  const email = `${role.toLowerCase()}@example.com`;
  const password = 'secret123';
  await request(app)
    .post('/api/auth/register')
    .send({ name: role, email, password, confirmPassword: password })
    .expect(201);
  await prisma.user.update({ where: { email }, data: { role, verified: true } });

  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password }).expect(200);
  return agent;
};

let admin: ReturnType<typeof request.agent>;
let user: ReturnType<typeof request.agent>;

const codes = (res: request.Response) => res.body.data.map((event: { code: string }) => event.code);

beforeEach(async () => {
  await prisma.booking.deleteMany(); // a test books tickets; bookings point at events and users
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  admin = await loggedInAs('ADMIN');
  user = await loggedInAs('USER');
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.$disconnect();
});

describe.each([
  ['post', '/api/events'],
  ['put', '/api/events/some-id'],
  ['delete', '/api/events/some-id'],
  ['post', '/api/events/some-id/add-seats'],
] as const)('%s %s is for admins only', (method, path) => {
  it('returns 401 when not logged in', async () => {
    await request(app)[method](path).expect(401);
  });

  it('returns 403 for a normal user', async () => {
    const res = await user[method](path).expect(403);

    expect(res.body.status).toBe('error');
  });
});

// E12: anyone can browse. Lists and search stay upcoming only (E9).
describe.each(['/api/events', '/api/events/search'])('GET %s is open to everyone', (path) => {
  const guest = () => request(app).get(path);

  it('returns the upcoming events when not logged in', async () => {
    await insert();

    const res = await guest().expect(200);

    expect(codes(res)).toEqual(['ROCK-2027']);
  });

  it('shows the same events to guests, users and admins (E9)', async () => {
    await insert();
    await insert({ code: 'JAZZ-2027', name: 'Jazz Evening', startsAt: inDays(40) });

    const forGuest = codes(await guest().expect(200));

    expect(forGuest).toEqual(['ROCK-2027', 'JAZZ-2027']);
    expect(codes(await user.get(path).expect(200))).toEqual(forGuest);
    expect(codes(await admin.get(path).expect(200))).toEqual(forGuest);
  });

  it('gives a guest only the PublicEvent fields', async () => {
    await insert();

    const [event] = (await guest().expect(200)).body.data;

    expect(Object.keys(event).sort()).toEqual([
      'category',
      'code',
      'description',
      'id',
      'name',
      'price',
      'seatsAvailable',
      'sellingFast',
      'startsAt',
      'venue',
    ]);
  });

  it('never shows a guest a deleted event (E8)', async () => {
    await insert({ code: 'GONE-2027', deletedAt: new Date() });
    await insert();

    expect(codes(await guest().expect(200))).toEqual(['ROCK-2027']);
  });

  it('never shows a guest an event that has started (E9)', async () => {
    await insert({ code: 'OLD-2026', startsAt: inDays(-1) });
    await insert();

    expect(codes(await guest().expect(200))).toEqual(['ROCK-2027']);
  });
});

// E12: one event, open to everyone. Started events still open (old shared
// links, My bookings); deleted or unknown ones are 404.
describe('GET /api/events/:id (E12)', () => {
  const PUBLIC_EVENT_KEYS = [
    'category',
    'code',
    'description',
    'id',
    'name',
    'price',
    'seatsAvailable',
    'sellingFast',
    'startsAt',
    'venue',
  ];

  it('returns the event to a guest, with only the PublicEvent fields', async () => {
    const { id, startsAt } = await insert();

    const res = await request(app).get(`/api/events/${id}`).expect(200);

    expect(Object.keys(res.body.data).sort()).toEqual(PUBLIC_EVENT_KEYS);
    expect(res.body.data).toEqual({
      id,
      code: 'ROCK-2027',
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: new Date(startsAt).toISOString(),
      price: 50000,
      seatsAvailable: 100,
      sellingFast: false,
      description: null,
    });
  });

  it('gives guests, users and admins the same reply', async () => {
    const { id } = await insert();

    const forGuest = (await request(app).get(`/api/events/${id}`).expect(200)).body;

    expect((await user.get(`/api/events/${id}`).expect(200)).body).toEqual(forGuest);
    expect((await admin.get(`/api/events/${id}`).expect(200)).body).toEqual(forGuest);
  });

  it('still returns an event that has started', async () => {
    const { id } = await insert({ code: 'OLD-2026', startsAt: inDays(-1) });

    const res = await request(app).get(`/api/events/${id}`).expect(200);

    expect(res.body.data.code).toBe('OLD-2026');
  });

  it.each([
    ['a guest', () => request(app)],
    ['a user', () => user],
    ['an admin', () => admin],
  ])('returns 404 "Event not found" for a deleted event, to %s', async (_who, as) => {
    const { id } = await insert({ deletedAt: new Date() });

    const res = await as().get(`/api/events/${id}`).expect(404);

    expect(res.body.status).toBe('error');
    expect(res.body.errors[0].message).toBe('Event not found');
  });

  it('returns 404 for a deleted event even to the user whose booking it cancelled (E8)', async () => {
    const { id } = await insert();
    await user.post(`/api/events/${id}/book`).send({ tickets: 2 }).expect(201);
    await admin.delete(`/api/events/${id}`).expect(200);

    const res = await user.get(`/api/events/${id}`).expect(404);

    expect(res.body.errors[0].message).toBe('Event not found');
  });

  it.each([
    ['an unknown id', randomUUID()],
    ['a malformed id', 'not-an-id'],
    ['a very long id', 'x'.repeat(500)],
    ['an id with quotes', encodeURIComponent("1' OR '1'='1")],
  ])('returns 404, not 500, for %s', async (_case, id) => {
    await insert();

    const res = await request(app).get(`/api/events/${id}`).expect(404);

    expect(res.body.errors[0].message).toBe('Event not found');
  });
});

describe('POST /api/events', () => {
  it('returns 201 with the new event, its code uppercased', async () => {
    const input = newEvent({ code: ' rock-2027 ' });

    const res = await admin.post('/api/events').send(input).expect(201);

    expect(res.body.data).toMatchObject({
      code: 'ROCK-2027',
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: input.startsAt,
      price: 50000,
      seatsAvailable: 100,
    });
    expect(res.body.data.id).toEqual(expect.any(String));
    expect(await prisma.event.count()).toBe(1);
  });

  it('returns 400 with a field error for each invalid field', async () => {
    const res = await admin.post('/api/events').send({ code: 'x', price: -1 }).expect(400);

    const fields = res.body.errors.map((error: { field: string }) => error.field);
    expect(fields).toEqual(
      expect.arrayContaining([
        'code',
        'name',
        'venue',
        'category',
        'startsAt',
        'price',
        'seatsAvailable',
      ]),
    );
  });

  it.each([
    ['price', { price: 300_000_001 }, 'Price can be at most ₹30,00,000'],
    [
      'seatsAvailable',
      { seatsAvailable: 1_000_001 },
      'Seats must be a whole number from 1 to 1,000,000',
    ],
  ])('returns 400 when %s is over its limit', async (field, changes, message) => {
    const res = await admin.post('/api/events').send(newEvent(changes)).expect(400);

    expect(res.body.errors).toEqual([{ field, message }]);
  });

  it('accepts the limits themselves', async () => {
    await admin
      .post('/api/events')
      .send(newEvent({ price: 300_000_000, seatsAvailable: 1_000_000 }))
      .expect(201);
  });

  it('returns 400 for a start time in the past (E5)', async () => {
    await admin
      .post('/api/events')
      .send(newEvent({ startsAt: inDays(-1) }))
      .expect(400);
  });

  it('returns 409 for a code that is already used, ignoring case (E2)', async () => {
    await admin.post('/api/events').send(newEvent()).expect(201);

    const res = await admin
      .post('/api/events')
      .send(newEvent({ code: 'rock-2027' }))
      .expect(409);

    expect(res.body.errors[0].message).toBe('Event code is already used');
  });

  it('returns 409 for the code of a deleted event (E2)', async () => {
    await insert({ deletedAt: new Date() });

    await admin.post('/api/events').send(newEvent()).expect(409);
  });

  it('returns 409, not 500, when the same code is created twice at the same moment', async () => {
    // As with duplicate emails: the lookup says "free", so only the
    // database's unique index can catch the second one.
    const racingApp = createApp({
      ...deps,
      events: { ...deps.events, findByCode: async () => null },
    });
    await insert();
    const racingAdmin = request.agent(racingApp);
    await racingAdmin
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'secret123' })
      .expect(200);

    const res = await racingAdmin.post('/api/events').send(newEvent()).expect(409);

    expect(res.body.errors[0].message).toBe('Event code is already used');
  });
});

describe('PUT /api/events/:id', () => {
  it('changes the details but never the seats (E6)', async () => {
    const { id } = await insert();

    const res = await admin
      .put(`/api/events/${id}`)
      .send(newEvent({ name: 'Rock Morning', price: 0, seatsAvailable: 999 }))
      .expect(200);

    expect(res.body.data).toMatchObject({ name: 'Rock Morning', price: 0, seatsAvailable: 100 });
  });

  it("returns 409 for another event's code (E2)", async () => {
    await insert({ code: 'JAZZ-1' });
    const { id } = await insert();

    await admin
      .put(`/api/events/${id}`)
      .send(newEvent({ code: 'JAZZ-1' }))
      .expect(409);
  });

  it('returns 409 for an event that has started (E7)', async () => {
    const { id } = await insert({ startsAt: inDays(-1) });

    await admin.put(`/api/events/${id}`).send(newEvent()).expect(409);
  });

  it('returns 404 for an event that does not exist', async () => {
    await admin.put('/api/events/missing-id').send(newEvent()).expect(404);
  });
});

describe('DELETE /api/events/:id', () => {
  it('hides the event from the list and search, but keeps the row (E8)', async () => {
    const { id } = await insert();

    await admin.delete(`/api/events/${id}`).expect(200);

    expect(codes(await user.get('/api/events').expect(200))).toEqual([]);
    expect(codes(await user.get('/api/events/search').expect(200))).toEqual([]);
    const row = await prisma.event.findUniqueOrThrow({ where: { id } });
    expect(row.deletedAt).not.toBeNull();
  });

  it('returns 404 the second time', async () => {
    const { id } = await insert();
    await admin.delete(`/api/events/${id}`).expect(200);

    await admin.delete(`/api/events/${id}`).expect(404);
  });
});

describe('POST /api/events/:id/add-seats', () => {
  it('adds the seats (E6)', async () => {
    const { id } = await insert();

    const res = await admin.post(`/api/events/${id}/add-seats`).send({ seats: 25 }).expect(200);

    expect(res.body.data.seatsAvailable).toBe(125);
  });

  it.each([0, -5, 1.5, 1_000_001])('returns 400 for %s seats', async (seats) => {
    const { id } = await insert();

    const res = await admin.post(`/api/events/${id}/add-seats`).send({ seats }).expect(400);

    expect(res.body.errors).toEqual([
      { field: 'seats', message: 'Seats must be a whole number from 1 to 1,000,000' },
    ]);
  });

  it('returns 409, not 500, when the total would be over 1,000,000 seats', async () => {
    const { id } = await insert({ seatsAvailable: 999_990 });

    const res = await admin.post(`/api/events/${id}/add-seats`).send({ seats: 11 }).expect(409);

    expect(res.body.errors[0].message).toBe('An event can have at most 1,000,000 seats');
    expect((await prisma.event.findUniqueOrThrow({ where: { id } })).seatsAvailable).toBe(999_990);
  });

  it('allows exactly 1,000,000 seats in total', async () => {
    const { id } = await insert({ seatsAvailable: 999_990 });

    await admin.post(`/api/events/${id}/add-seats`).send({ seats: 10 }).expect(200);
  });
});

// The service checks the event first, then writes. An event can start, or be
// deleted, between the two, so the write itself must check again. These apps
// read the event as it was a moment ago; only the database knows better.
describe('a change that loses a race with the clock or a delete', () => {
  const racingAdmin = async (seen: { startsAt?: Date; deletedAt?: null }) => {
    const racingApp = createApp({
      ...deps,
      events: {
        ...deps.events,
        findById: async (id) => {
          const event = await deps.events.findById(id);
          return event && { ...event, ...seen };
        },
      },
    });
    const agent = request.agent(racingApp);
    await agent
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'secret123' })
      .expect(200);
    return agent;
  };
  const row = (id: string) => prisma.event.findUniqueOrThrow({ where: { id } });
  const stillUpcoming = { startsAt: new Date(Date.now() + 30 * DAY_MS) };

  it('does not edit an event that has started meanwhile', async () => {
    const { id } = await insert({ startsAt: inDays(-1) });
    const agent = await racingAdmin(stillUpcoming);

    const res = await agent
      .put(`/api/events/${id}`)
      .send(newEvent({ name: 'Too late' }))
      .expect(409);

    expect(res.body.errors[0].message).toBe('This event has already started');
    expect((await row(id)).name).toBe('Rock Night');
  });

  it('does not delete an event that has started meanwhile', async () => {
    const { id } = await insert({ startsAt: inDays(-1) });
    const agent = await racingAdmin(stillUpcoming);

    await agent.delete(`/api/events/${id}`).expect(409);

    expect((await row(id)).deletedAt).toBeNull();
  });

  it('does not add seats to an event that has started meanwhile', async () => {
    const { id } = await insert({ startsAt: inDays(-1) });
    const agent = await racingAdmin(stillUpcoming);

    await agent.post(`/api/events/${id}/add-seats`).send({ seats: 5 }).expect(409);

    expect((await row(id)).seatsAvailable).toBe(100);
  });

  it.each([
    [
      'edit',
      (agent: ReturnType<typeof request.agent>, id: string) =>
        agent.put(`/api/events/${id}`).send(newEvent({ name: 'Too late' })),
    ],
    [
      'delete',
      (agent: ReturnType<typeof request.agent>, id: string) => agent.delete(`/api/events/${id}`),
    ],
    [
      'add seats to',
      (agent: ReturnType<typeof request.agent>, id: string) =>
        agent.post(`/api/events/${id}/add-seats`).send({ seats: 5 }),
    ],
  ])('does not %s an event deleted meanwhile', async (_case, change) => {
    const deletedAt = new Date();
    const { id } = await insert({ deletedAt });
    const agent = await racingAdmin({ deletedAt: null });

    await change(agent, id).expect(404);

    const after = await row(id);
    expect(after).toMatchObject({ name: 'Rock Night', seatsAvailable: 100, deletedAt });
  });
});

describe('GET /api/events', () => {
  it('shows only upcoming events, earliest first (E9)', async () => {
    await insert({ code: 'LATER', startsAt: inDays(20) });
    await insert({ code: 'STARTED', startsAt: inDays(-1) });
    await insert({ code: 'SOONER', startsAt: inDays(10) });

    const res = await user.get('/api/events').expect(200);

    expect(codes(res)).toEqual(['SOONER', 'LATER']);
  });

  it('returns 12 events per page (E9)', async () => {
    for (let n = 1; n <= 13; n++) {
      await insert({ code: `EVENT-${n}`, startsAt: inDays(n) });
    }

    const first = await user.get('/api/events').expect(200);
    const second = await user.get('/api/events').query({ page: 2 }).expect(200);

    expect(first.body.data).toHaveLength(12);
    expect(first.body.meta).toEqual({ page: 1, pageSize: 12, total: 13, totalPages: 2 });
    expect(codes(second)).toEqual(['EVENT-13']);
  });

  it('returns 400 for page 0', async () => {
    await user.get('/api/events').query({ page: 0 }).expect(400);
  });
});

describe('GET /api/events/search (E10)', () => {
  it('finds matches for a guest, by name (E12)', async () => {
    const res = await request(app).get('/api/events/search?name=rock').expect(200);

    // Not "Rock Reunion" (started) or "Rock Tribute" (deleted).
    expect(codes(res)).toEqual(['ROCK']);
  });

  const rockDay = inDays(10);
  const jazzDay = inDays(20);

  beforeEach(async () => {
    await insert({ code: 'ROCK', startsAt: rockDay, price: 50000 });
    await insert({
      code: 'JAZZ',
      name: 'Jazz Evening',
      venue: 'Town Hall',
      startsAt: jazzDay,
      price: 80000,
    });
    await insert({
      code: 'TECH',
      name: 'Tech Summit',
      venue: 'Convention Centre',
      category: 'conference',
      startsAt: inDays(30),
      price: 0,
    });
    // Neither of these may ever show up.
    await insert({ code: 'STARTED', name: 'Rock Reunion', startsAt: inDays(-1) });
    await insert({ code: 'DELETED', name: 'Rock Tribute', deletedAt: new Date() });
  });

  it.each([
    ['no filters', {}, ['ROCK', 'JAZZ', 'TECH']],
    ['part of the name, ignoring case', { name: 'oCk nI' }, ['ROCK']],
    ['part of the venue, ignoring case', { venue: 'hall' }, ['JAZZ']],
    ['category', { category: 'concert' }, ['ROCK', 'JAZZ']],
    ['price range, including both ends', { minPrice: 50000, maxPrice: 80000 }, ['ROCK', 'JAZZ']],
    ['free events', { maxPrice: 0 }, ['TECH']],
    ['date range, including both ends', { from: rockDay, to: jazzDay }, ['ROCK', 'JAZZ']],
    ['two filters that both match', { category: 'concert', venue: 'hall' }, ['JAZZ']],
    ['two filters where only one matches', { category: 'conference', name: 'rock' }, []],
  ])('filters by %s', async (_case, query, expected) => {
    const res = await user.get('/api/events/search').query(query).expect(200);

    expect(codes(res)).toEqual(expected);
    expect(res.body.meta.total).toBe(expected.length);
  });

  it('returns 400 for an unknown category', async () => {
    await user.get('/api/events/search').query({ category: 'party' }).expect(400);
  });
});

// E14.
describe.each(['/api/events', '/api/events/search'])('GET %s sorted', (path) => {
  const get = (query: object) => request(app).get(path).query(query);

  const day = (days: number) => inDays(days);

  beforeEach(async () => {
    await insert({ code: 'B', name: 'beta Bash', price: 30000, startsAt: day(1) });
    await insert({ code: 'G', name: 'Gamma Gala', price: 10000, startsAt: day(2) });
    await insert({ code: 'A', name: 'alpha Jam', price: 20000, startsAt: day(3) });
    await insert({ code: 'D', name: 'Delta Days', price: 20000, startsAt: day(4) });
  });

  it.each([
    ['nothing: soonest first', {}, ['B', 'G', 'A', 'D']],
    ['date', { sort: 'date' }, ['B', 'G', 'A', 'D']],
    ['price-asc, equal prices soonest first', { sort: 'price-asc' }, ['G', 'A', 'D', 'B']],
    ['price-desc, equal prices soonest first', { sort: 'price-desc' }, ['B', 'A', 'D', 'G']],
    ['name, ignoring case', { sort: 'name' }, ['A', 'B', 'D', 'G']],
  ])('orders by %s', async (_case, query, expected) => {
    const res = await get(query).expect(200);

    expect(codes(res)).toEqual(expected);
  });

  it('puts names that differ only in case in start-time order', async () => {
    await insert({ code: 'ROCK-3', name: 'ROCK NIGHT', startsAt: day(15) });
    await insert({ code: 'ROCK-1', name: 'Rock Night', startsAt: day(5) });
    await insert({ code: 'ROCK-2', name: 'rock night', startsAt: day(10) });

    const res = await get({ sort: 'name' }).expect(200);

    expect(codes(res).slice(-3)).toEqual(['ROCK-1', 'ROCK-2', 'ROCK-3']);
  });

  it.each(['oldest', ''])('returns 400 for sort=%j', async (sort) => {
    const res = await get({ sort }).expect(400);

    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'sort' })]);
  });

  it('returns 400 for two sorts at once', async () => {
    await request(app).get(`${path}?sort=name&sort=date`).expect(400);
  });
});

// Many events that tie on the sorted value, and on the start time too.
describe.each(['date', 'price-asc', 'price-desc', 'name'] as const)(
  'pages sorted by %s with ties',
  (sort) => {
    const starts = [inDays(5), inDays(6)];
    // Ids in no particular order, so insertion order cannot stand in for them.
    const events = Array.from({ length: 30 }, (_, n) => ({
      ...newEvent({
        code: `TIE-${n}`,
        name: ['Show', 'gala', 'show', 'GALA'][n % 4]!,
        price: Math.floor(n / 4) % 2 ? 200 : 100,
        startsAt: starts[Math.floor(n / 2) % 2]!,
      }),
      id: `evt-${String((n * 7) % 30).padStart(2, '0')}`,
    }));

    const compare = (a: (typeof events)[number], b: (typeof events)[number]) =>
      (sort === 'price-asc' ? a.price - b.price : 0) ||
      (sort === 'price-desc' ? b.price - a.price : 0) ||
      (sort === 'name' ? a.name.toLowerCase().localeCompare(b.name.toLowerCase()) : 0) ||
      a.startsAt.localeCompare(b.startsAt) ||
      a.id.localeCompare(b.id);

    it('never repeats or skips an event, and breaks ties by start time then id', async () => {
      await prisma.event.createMany({ data: events });

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const res = await request(app).get('/api/events').query({ sort, page }).expect(200);
        seen.push(...res.body.data.map((event: { id: string }) => event.id));
      }

      expect(seen).toEqual([...events].sort(compare).map((event) => event.id));
    });
  },
);

describe('GET /api/events/search, sorted with filters and pages (E14)', () => {
  it('sorts only the matching events, across pages', async () => {
    for (let n = 1; n <= 14; n++) {
      await insert({ code: `HALL-${n}`, venue: 'Town Hall', price: n * 100, startsAt: inDays(n) });
    }
    await insert({ code: 'OTHER', venue: 'Palace Grounds', price: 99999 });

    const query = { venue: 'hall', sort: 'price-desc' };
    const first = await request(app).get('/api/events/search').query(query).expect(200);
    const second = await request(app)
      .get('/api/events/search')
      .query({ ...query, page: 2 })
      .expect(200);

    expect(codes(first)).toEqual(Array.from({ length: 12 }, (_, i) => `HALL-${14 - i}`));
    expect(codes(second)).toEqual(['HALL-2', 'HALL-1']);
    expect(second.body.meta).toEqual({ page: 2, pageSize: 12, total: 14, totalPages: 2 });
  });
});
