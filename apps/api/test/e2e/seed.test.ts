import { EVENT_CATEGORIES } from '@event-booking/shared';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { runE2eSeed } from './seed.js';

const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });
const login = (email: string, password: string) =>
  request(app).post('/api/auth/login').send({ email, password });

// The browser tests rely on exactly these accounts and events.
const USER = { email: 'asha@example.com', password: 'asha-secret-123', name: 'Asha Rao' };
const ADMIN = { email: 'admin@example.com', password: 'admin-secret-123', name: 'Dev Admin' };
const DEV_URL = 'postgresql://booking:booking@localhost:5440/event_booking';
const TEST_URL = process.env.DATABASE_URL;
const TEST_CACHE_URL = 'redis://localhost:6391/2'; // as in apps/web/e2e/support/env.ts

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('runE2eSeed: the guard', () => {
  it('refuses a database that is not the test database, and touches nothing', async () => {
    await prisma.user.create({
      data: {
        name: 'Bystander',
        email: 'bystander@example.com',
        passwordHash: 'x',
        verified: true,
      },
    });

    await expect(runE2eSeed(DEV_URL)).rejects.toThrow(/test database/i);

    expect(await prisma.user.count()).toBe(1); // not even cleared
    expect(await prisma.event.count()).toBe(0);
  });

  it('refuses when no URL is given at all', async () => {
    await expect(runE2eSeed('')).rejects.toThrow(/test database/i);
  });
});

describe('runE2eSeed: what it leaves behind', () => {
  it('clears what was there first: users, events and bookings', async () => {
    const stray = await prisma.user.create({
      data: { name: 'Stray', email: 'stray@example.com', passwordHash: 'x', verified: true },
    });
    const event = await prisma.event.create({
      data: {
        code: 'STRAY-1',
        name: 'Stray Event',
        venue: 'Nowhere',
        category: 'concert',
        startsAt: new Date(Date.now() + 86_400_000),
        price: 100,
        seatsAvailable: 5,
      },
    });
    await prisma.booking.create({
      data: { userId: stray.id, eventId: event.id, tickets: 1, totalPrice: 100 },
    });

    await runE2eSeed();

    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.user.findUnique({ where: { email: 'stray@example.com' } })).toBeNull();
    expect(await prisma.event.findUnique({ where: { code: 'STRAY-1' } })).toBeNull();
  });

  it('creates a verified user who can log in', async () => {
    await runE2eSeed();

    const user = await prisma.user.findUniqueOrThrow({ where: { email: USER.email } });
    expect(user).toMatchObject({ name: USER.name, role: 'USER', verified: true });
    expect((await login(USER.email, USER.password)).status).toBe(200);
  });

  it('creates an admin who can log in', async () => {
    await runE2eSeed();

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: ADMIN.email } });
    expect(admin).toMatchObject({ name: ADMIN.name, role: 'ADMIN', verified: true });
    expect((await login(ADMIN.email, ADMIN.password)).status).toBe(200);
  });

  it('creates the events the browser tests use', async () => {
    await runE2eSeed();

    const events = await prisma.event.findMany({ orderBy: { code: 'asc' } });
    expect(
      events.map(({ code, name, category, price, seatsAvailable }) => ({
        code,
        name,
        category,
        price,
        seatsAvailable,
      })),
    ).toEqual([
      { code: 'HAMLET-E2E', name: 'Hamlet', category: 'theatre', price: 75000, seatsAvailable: 0 },
      {
        code: 'JAZZ-E2E',
        name: 'Jazz Evening',
        category: 'concert',
        price: 80000,
        seatsAvailable: 120,
      },
      {
        code: 'ROCK-E2E',
        name: 'Rock Night',
        category: 'concert',
        price: 50000,
        seatsAvailable: 48,
      },
      { code: 'RUN-E2E', name: 'City Marathon', category: 'sports', price: 0, seatsAvailable: 6 },
      {
        code: 'SUMMIT-E2E',
        name: 'Tech Summit',
        category: 'conference',
        price: 250000,
        seatsAvailable: 200,
      },
    ]);
    // Every category is there, so filters have something to find.
    expect(new Set(events.map((event) => event.category))).toEqual(new Set(EVENT_CATEGORIES));
  });

  it('dates every event well in the future, so none has started during a test run', async () => {
    await runE2eSeed();

    const events = await prisma.event.findMany();
    const inAWeek = Date.now() + 7 * 86_400_000;
    for (const event of events) expect(event.startsAt.getTime()).toBeGreaterThan(inAWeek);
  });

  it('can run again and again: the same data every time, no bookings or sessions left', async () => {
    await runE2eSeed();
    await login(USER.email, USER.password); // makes a session
    await runE2eSeed();

    expect(await prisma.event.count()).toBe(5);
    expect(await prisma.user.count()).toBe(2);
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.session.count()).toBe(0);
  });
});

// The e2e API caches the event list; after a reseed its old entries would
// show events that are gone.
describe('runE2eSeed: the cache', () => {
  it('empties the test cache', async () => {
    const cache = new Redis(TEST_CACHE_URL);
    await cache.set('cache:v1:events:0:list:1', '{"events":[],"total":0}');

    await runE2eSeed(TEST_URL, TEST_CACHE_URL);

    expect(await cache.dbsize()).toBe(0);
    await cache.quit();
  });

  it('refuses any other Redis, and touches nothing', async () => {
    await prisma.user.create({
      data: {
        name: 'Bystander',
        email: 'bystander@example.com',
        passwordHash: 'x',
        verified: true,
      },
    });

    await expect(runE2eSeed(TEST_URL, 'redis://localhost:6392')).rejects.toThrow(/test cache/i);

    expect(await prisma.user.count()).toBe(1);
  });
});

// The e2e API's relay would otherwise send emails for bookings just wiped.
describe('runE2eSeed: the outbox', () => {
  it('leaves no outbox rows and no record of sent emails', async () => {
    await prisma.outboxMessage.create({
      data: { type: 'booking.confirmed', payload: { bookingId: 'b1' } },
    });
    await prisma.sentEmail.create({ data: { key: 'booking-confirmed_b1' } });

    await runE2eSeed();

    expect(await prisma.outboxMessage.count()).toBe(0);
    expect(await prisma.sentEmail.count()).toBe(0);
  });
});
