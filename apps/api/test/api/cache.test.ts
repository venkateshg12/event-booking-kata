import { once } from 'node:events';

import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createCache, createDeps } from '../../src/config/deps.js';
import { createCacheRedis } from '../../src/config/redis.js';

// backend/caching §6: the public reads with the cache on (the test Redis,
// database 0), and with the cache Redis unreachable.
const url = process.env.TEST_REDIS_URL!;
const PASSWORD = 'secret123';
const DAY_MS = 24 * 60 * 60 * 1000;
const VERSION_KEY = 'cache:v1:ver:events';

const base = { ...createDeps(), mailer: { send: async () => {} } };
let redis: Redis;
let app: ReturnType<typeof createApp>;
let admin: ReturnType<typeof request.agent>;
let asha: ReturnType<typeof request.agent>;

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

const newEvent = (changes: object = {}) => ({
  code: 'ROCK-2027',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  category: 'concert',
  startsAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
  price: 50000,
  seatsAvailable: 100,
  ...changes,
});

const createEvent = async (changes: object = {}) =>
  (await admin.post('/api/events').send(newEvent(changes)).expect(201)).body.data as {
    id: string;
  };

const listed = async () => (await request(app).get('/api/events').expect(200)).body.data;
const page = (id: string) => request(app).get(`/api/events/${id}`);
const version = () => redis.get(VERSION_KEY);

const clearDatabase = async () => {
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
};

beforeAll(async () => {
  redis = createCacheRedis(url);
  if (redis.status !== 'ready') await once(redis, 'ready');
});

afterAll(async () => {
  await clearDatabase();
  await prisma.$disconnect();
  await redis.quit();
});

describe('with the cache on', () => {
  beforeEach(async () => {
    await redis.flushdb();
    await clearDatabase();
    app = createApp({ ...base, cache: createCache(url) });
    admin = await loggedInAs('admin', 'ADMIN');
    asha = await loggedInAs('asha', 'USER');
  });

  it('keeps the list, a search and the event page in Redis', async () => {
    const { id } = await createEvent();

    await listed();
    await request(app).get('/api/events/search').query({ venue: 'Palace' }).expect(200);
    await page(id).expect(200);
    await redis.ping();

    const keys = await redis.keys('cache:v1:events:*');
    expect(keys.some((key) => /:list:1$/.test(key))).toBe(true);
    expect(keys.some((key) => /:search:[0-9a-f]{16}:1$/.test(key))).toBe(true);
    expect(keys.some((key) => key.endsWith(`:one:${id}`))).toBe(true);
  });

  it('serves each sort from its own entry (E14)', async () => {
    await createEvent({ code: 'B-1', name: 'Beta', price: 100 });
    await createEvent({ code: 'A-1', name: 'Alpha', price: 200 });
    const names = async (sort: string) =>
      (await request(app).get('/api/events').query({ sort }).expect(200)).body.data.map(
        (event: { name: string }) => event.name,
      );

    for (let read = 1; read <= 2; read++) {
      expect(await names('name')).toEqual(['Alpha', 'Beta']);
      expect(await names('price-asc')).toEqual(['Beta', 'Alpha']);
    }
  });

  it('shows the new seat count at once after a booking and a cancel', async () => {
    const { id } = await createEvent();
    await listed();
    await page(id).expect(200);

    const booked = await asha.post(`/api/events/${id}/book`).send({ tickets: 3 }).expect(201);
    expect((await listed())[0]).toMatchObject({ id, seatsAvailable: 97 });
    expect((await page(id)).body.data).toMatchObject({ seatsAvailable: 97 });

    await asha.post(`/api/bookings/${booked.body.data.id}/cancel`).expect(200);
    expect((await listed())[0]).toMatchObject({ id, seatsAvailable: 100 });
    expect((await page(id)).body.data).toMatchObject({ seatsAvailable: 100 });
  });

  // E16: worked out from the bookings on every read, like the seats.
  it('reads sellingFast live, and never stores it', async () => {
    const { id } = await createEvent({ seatsAvailable: 10 });
    await listed();
    await page(id).expect(200);

    const booked = await asha.post(`/api/events/${id}/book`).send({ tickets: 7 }).expect(201);
    expect((await listed())[0]).toMatchObject({ sellingFast: true });
    expect((await page(id)).body.data).toMatchObject({ sellingFast: true });

    for (const key of await redis.keys('cache:v1:events:*')) {
      expect(await redis.get(key)).not.toContain('sellingFast');
    }

    await asha.post(`/api/bookings/${booked.body.data.id}/cancel`).expect(200);
    expect((await listed())[0]).toMatchObject({ sellingFast: false });
  });

  // E17: entries cached before the field existed have no description.
  it('gives null for an entry cached without a description', async () => {
    const { id } = await createEvent();
    await listed();
    await page(id).expect(200);
    await redis.ping();
    for (const key of await redis.keys('cache:v1:events:*')) {
      const old = (await redis.get(key))!.replaceAll(/,?"description":null/g, '');
      await redis.set(key, old, 'KEEPTTL');
    }

    expect((await listed())[0]).toMatchObject({ description: null });
    expect((await page(id)).body.data).toMatchObject({ description: null });
  });

  it('does not bump the version for a booking, a cancel or add-seats', async () => {
    const { id } = await createEvent();
    const before = await version();

    const booked = await asha.post(`/api/events/${id}/book`).send({ tickets: 1 }).expect(201);
    await asha.post(`/api/bookings/${booked.body.data.id}/cancel`).expect(200);
    await admin.post(`/api/events/${id}/add-seats`).send({ seats: 5 }).expect(200);

    expect(await version()).toBe(before);
    expect((await listed())[0]).toMatchObject({ seatsAvailable: 105 });
  });

  // E15: the admin's numbers are never cached.
  it('shows the admin the new numbers at once after a booking, a cancel and add-seats', async () => {
    const { id } = await createEvent();
    const row = async () =>
      (await admin.get('/api/admin/events').expect(200)).body.data[0] as object;
    const totals = async () =>
      (await admin.get('/api/admin/stats').expect(200)).body.data as object;
    await listed();
    expect(await row()).toMatchObject({ totalSeats: 100, ticketsSold: 0 });
    expect(await totals()).toMatchObject({ ticketsSold: 0 });

    const booked = await asha.post(`/api/events/${id}/book`).send({ tickets: 3 }).expect(201);
    expect(await row()).toMatchObject({ seatsAvailable: 97, ticketsSold: 3 });
    expect(await totals()).toMatchObject({ ticketsSold: 3 });

    await asha.post(`/api/bookings/${booked.body.data.id}/cancel`).expect(200);
    expect(await row()).toMatchObject({ seatsAvailable: 100, ticketsSold: 0 });
    expect(await totals()).toMatchObject({ ticketsSold: 0 });

    await admin.post(`/api/events/${id}/add-seats`).send({ seats: 5 }).expect(200);
    expect(await row()).toMatchObject({ seatsAvailable: 105, totalSeats: 105 });
  });

  it('lists a new event at once', async () => {
    await listed();

    await createEvent();

    expect(await listed()).toHaveLength(1);
  });

  it('shows an edited name on the next request', async () => {
    const { id } = await createEvent();
    await listed();
    await page(id).expect(200);

    await admin
      .put(`/api/events/${id}`)
      .send({ ...newEvent({ name: 'Rock Morning' }), seatsAvailable: undefined })
      .expect(200);

    expect((await listed())[0]).toMatchObject({ name: 'Rock Morning' });
    expect((await page(id)).body.data).toMatchObject({ name: 'Rock Morning' });
  });

  it('drops a deleted event from the list, and its page is 404', async () => {
    const { id } = await createEvent();
    await listed();
    await page(id).expect(200);

    await admin.delete(`/api/events/${id}`).expect(200);

    expect(await listed()).toEqual([]);
    await page(id).expect(404);
  });

  // A bump lost to a Redis outage: the cached event is still there, but the
  // live seat read finds no event.
  it('does not show an event deleted behind the cache', async () => {
    const { id } = await createEvent();
    await listed();
    await page(id).expect(200);

    await prisma.event.update({ where: { id }, data: { deletedAt: new Date() } });

    expect(await listed()).toEqual([]);
    await page(id).expect(404);
  });
});

describe('with the cache Redis unreachable', () => {
  beforeEach(async () => {
    await clearDatabase();
    // Nothing listens on this port.
    app = createApp({ ...base, cache: createCache('redis://localhost:6399') });
    admin = await loggedInAs('admin', 'ADMIN');
    asha = await loggedInAs('asha', 'USER');
  });

  it('still serves every public read and every change', async () => {
    const { id } = await createEvent();

    expect(await listed()).toHaveLength(1);
    await request(app).get('/api/events/search').query({ venue: 'Palace' }).expect(200);
    await page(id).expect(200);
    await asha.post(`/api/events/${id}/book`).send({ tickets: 2 }).expect(201);
    expect((await page(id)).body.data).toMatchObject({ seatsAvailable: 98 });

    await admin
      .put(`/api/events/${id}`)
      .send({ ...newEvent({ name: 'Rock Morning' }), seatsAvailable: undefined })
      .expect(200);
    expect((await listed())[0]).toMatchObject({ name: 'Rock Morning' });
    await admin.delete(`/api/events/${id}`).expect(200);
    await page(id).expect(404);
  });
});

describe('without a cache Redis at all', () => {
  it('reads the database (REDIS_CACHE_URL unset)', async () => {
    await clearDatabase();
    app = createApp({ ...base, cache: createCache('') });
    admin = await loggedInAs('admin', 'ADMIN');
    const { id } = await createEvent();

    expect(await listed()).toHaveLength(1);
    await page(id).expect(200);
  });
});
