import { EVENT_CATEGORIES, updateEventSchema } from '@event-booking/shared';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { seedAdmin } from '../../src/seed/seedAdmin.js';
import {
  assertDemoSeedAllowed,
  demoEvents,
  seedDemoEvents,
} from '../../src/seed/seedDemoEvents.js';

const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const admin = { name: 'Admin', email: 'admin@example.com', password: 'admin-secret-123' };
const login = (password: string) =>
  request(app).post('/api/auth/login').send({ email: admin.email, password });

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seedAdmin', () => {
  it('creates a verified admin', async () => {
    await seedAdmin(admin);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: admin.email } });
    expect(user).toMatchObject({ role: 'ADMIN', verified: true });
    expect(user.passwordHash).not.toBe(admin.password);
  });

  it('creates an admin who can log in straight away', async () => {
    await seedAdmin(admin);

    const res = await login(admin.password).expect(200);

    expect(res.body.data.role).toBe('ADMIN');
  });

  it('can be run again without making a second admin', async () => {
    await seedAdmin(admin);
    await seedAdmin(admin);

    expect(await prisma.user.count()).toBe(1);
  });

  it('takes over an account someone else registered with that email', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...admin, password: 'squatter-pass', confirmPassword: 'squatter-pass' })
      .expect(201);

    await seedAdmin(admin);

    await login('squatter-pass').expect(401);
    await login(admin.password).expect(200);
  });
});

// A separate command (`pnpm db:seed:demo`) for trying the app by hand.
describe('seedDemoEvents', () => {
  const codesOnPage = async (page: number) => {
    const res = await request(app).get(`/api/events?page=${page}`).expect(200);
    return res.body.data.map((event: { code: string }) => event.code) as string[];
  };

  beforeEach(async () => {
    await prisma.booking.deleteMany();
    await prisma.event.deleteMany();
  });

  describe('the events', () => {
    const events = demoEvents(new Date());

    it('has enough for two pages, upcoming, across all four categories', () => {
      expect(events.length).toBeGreaterThan(12);
      expect(new Set(events.map((event) => event.category))).toEqual(new Set(EVENT_CATEGORIES));
      for (const event of events) expect(event.startsAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('has a free event, one with 6 seats left and a sold-out one', () => {
      expect(events.some((event) => event.price === 0)).toBe(true);
      expect(events.filter((event) => event.seatsAvailable === 6)).toHaveLength(1);
      expect(events.some((event) => event.seatsAvailable === 0)).toBe(true);
    });

    it('has a different, DEMO-prefixed code for each, so they are easy to spot', () => {
      const codes = events.map((event) => event.code);

      expect(new Set(codes).size).toBe(codes.length);
      for (const code of codes) expect(code).toMatch(/^DEMO-/);
    });

    it('follows the same rules as events made by an admin (E1, E3, E4)', () => {
      // The schema takes the start time as ISO text, and ignores the seats.
      for (const event of events) {
        const input = { ...event, startsAt: event.startsAt.toISOString() };
        expect(updateEventSchema.safeParse(input).success, event.code).toBe(true);
      }
    });
  });

  it('saves every event', async () => {
    const result = await seedDemoEvents();

    expect(await prisma.event.count()).toBe(demoEvents(new Date()).length);
    expect(result).toEqual({ created: await prisma.event.count(), existing: 0 });
  });

  it('fills two pages of the public list, earliest first (E9)', async () => {
    await seedDemoEvents();

    const first = await codesOnPage(1);
    const second = await codesOnPage(2);

    expect(first).toHaveLength(12);
    expect(second.length).toBeGreaterThan(0);
    expect(new Set([...first, ...second]).size).toBe(first.length + second.length);
  });

  it('can be run again without duplicates or errors', async () => {
    await seedDemoEvents();
    const total = await prisma.event.count();

    const again = await seedDemoEvents();

    expect(await prisma.event.count()).toBe(total);
    expect(again).toEqual({ created: 0, existing: total });
  });

  it('keeps the seats and bookings of an event that was already there', async () => {
    await seedDemoEvents();
    const { id } = await prisma.event.findFirstOrThrow({ where: { seatsAvailable: { gt: 6 } } });
    await prisma.event.update({ where: { id }, data: { seatsAvailable: 7 } });

    await seedDemoEvents();

    expect((await prisma.event.findUniqueOrThrow({ where: { id } })).seatsAvailable).toBe(7);
  });

  it('leaves other events alone', async () => {
    await prisma.event.create({
      data: { ...demoEvents(new Date())[0]!, code: 'MINE-1', name: 'My own event' },
    });

    await seedDemoEvents();

    expect(await prisma.event.findUnique({ where: { code: 'MINE-1' } })).not.toBeNull();
  });

  it('is not part of the admin seed: seeding an admin creates no events', async () => {
    await seedAdmin(admin);

    expect(await prisma.event.count()).toBe(0);
  });

  it('refuses to run in production', () => {
    expect(() => assertDemoSeedAllowed({ NODE_ENV: 'production' })).toThrow(/production/i);
    expect(() => assertDemoSeedAllowed({ NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertDemoSeedAllowed({})).not.toThrow();
  });
});
