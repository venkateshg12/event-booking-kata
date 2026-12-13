import { Redis } from 'ioredis';

import { prisma } from '../../src/config/db.js';
import { DATABASE_URL, REDIS_CACHE_URL, REDIS_URL } from '../../src/constants/env.js';
import { seedAdmin } from '../../src/seed/seedAdmin.js';
import { bcryptHasher } from '../../src/utils/auth/password.js';
import { assertTestCache, assertTestDatabase, assertTestLimiter } from './guard.js';

// The accounts the browser tests log in with (apps/web/e2e/support/accounts.ts
// has the same values).
const USER = { name: 'Asha Rao', email: 'asha@example.com', password: 'asha-secret-123' };
const ADMIN = { name: 'Dev Admin', email: 'admin@example.com', password: 'admin-secret-123' };

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (inDays: number, hourUtc: number) => {
  const date = new Date(Date.now() + inDays * DAY_MS);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
};

// Far enough ahead (14+ days) that nothing starts while a test run is going.
// 13:00 UTC is 6:30 PM in India. Prices are in paise.
const events = () => [
  {
    code: 'ROCK-E2E',
    name: 'Rock Night',
    venue: 'Palace Grounds',
    category: 'concert' as const,
    startsAt: at(14, 13),
    price: 50000,
    seatsAvailable: 48,
  },
  {
    code: 'JAZZ-E2E',
    name: 'Jazz Evening',
    venue: 'Town Hall',
    category: 'concert' as const,
    startsAt: at(15, 14),
    price: 80000,
    seatsAvailable: 120,
  },
  {
    code: 'RUN-E2E',
    name: 'City Marathon',
    venue: 'Cubbon Park',
    category: 'sports' as const,
    startsAt: at(16, 10),
    price: 0,
    seatsAvailable: 6,
  },
  {
    code: 'HAMLET-E2E',
    name: 'Hamlet',
    venue: 'Ranga Shankara',
    category: 'theatre' as const,
    startsAt: at(17, 13),
    price: 75000,
    seatsAvailable: 0,
  },
  {
    code: 'SUMMIT-E2E',
    name: 'Tech Summit',
    venue: 'Convention Centre',
    category: 'conference' as const,
    startsAt: at(18, 4),
    price: 250000,
    seatsAvailable: 200,
  },
];

// Wipes the database and fills it with the browser tests' data. It stops
// before touching anything unless BOTH the URL it is given and the URL the
// database client really connects with (DATABASE_URL) are the test database,
// and the cache and rate limiter it is given (if any) are the test ones.
export async function runE2eSeed(
  databaseUrl: string | undefined = DATABASE_URL,
  cacheUrl: string = REDIS_CACHE_URL,
  limiterUrl: string = REDIS_URL,
) {
  assertTestDatabase(databaseUrl);
  assertTestDatabase(DATABASE_URL);
  if (cacheUrl) assertTestCache(cacheUrl);
  if (limiterUrl) assertTestLimiter(limiterUrl);

  // Children first, so no foreign key is in the way.
  await prisma.outboxMessage.deleteMany(); // or the relay would email about wiped bookings
  await prisma.sentEmail.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.verificationLink.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();

  await prisma.user.create({
    data: {
      name: USER.name,
      email: USER.email,
      passwordHash: await bcryptHasher.hash(USER.password),
      verified: true,
    },
  });
  await seedAdmin(ADMIN);
  await prisma.event.createMany({ data: events() });

  // The e2e API's cache would still list the events just wiped, and its
  // limiter would still count the logins of the last run.
  for (const url of [cacheUrl, limiterUrl]) if (url) await empty(url);
}

async function empty(url: string) {
  const redis = new Redis(url);
  try {
    await redis.flushdb();
  } finally {
    await redis.quit();
  }
}
