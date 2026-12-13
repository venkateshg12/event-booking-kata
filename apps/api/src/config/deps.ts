import {
  GMAIL_SENDER_EMAIL,
  GMAIL_SENDER_REFRESH_TOKEN,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  NODE_ENV,
  REDIS_CACHE_URL,
  REDIS_URL,
  TRUST_PROXY,
} from '../constants/env.js';
import { createOutboxSignal } from '../jobs/outbox/signal.js';
import type { JobDeps, StartedJobs } from '../jobs/start.js';
import { prismaAdminRepository } from '../repositories/admin.repository.js';
import { prismaBookingRepository } from '../repositories/booking.repository.js';
import { prismaEventRepository } from '../repositories/event.repository.js';
import { prismaMaintenanceRepository } from '../repositories/maintenance.repository.js';
import { prismaNotificationRepository } from '../repositories/notification.repository.js';
import { prismaOutboxRepository } from '../repositories/outbox.repository.js';
import { prismaSentEmailRepository } from '../repositories/sentEmail.repository.js';
import { prismaSessionRepository } from '../repositories/session.repository.js';
import { prismaUserRepository } from '../repositories/user.repository.js';
import { prismaVerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { AdminDeps } from '../services/admin.service.js';
import type { AuthDeps } from '../services/auth.service.js';
import type { BookingDeps } from '../services/booking.service.js';
import type { EventDeps } from '../services/event.service.js';
import { googleVerifier } from '../utils/auth/google.js';
import { bcryptHasher } from '../utils/auth/password.js';
import { noCache } from '../utils/cache/noCache.js';
import { createRedisCache } from '../utils/cache/redisCache.js';
import type { Cache } from '../utils/cache/types.js';
import { systemClock } from '../utils/date/date.js';
import { gmailMailer } from '../utils/email/gmailMailer.js';
import type { ReadinessChecks } from '../utils/health/readiness.js';
import { consoleMailer } from '../utils/email/mailer.js';
import { createMemoryStore } from '../utils/rateLimiter/memoryStore.js';
import { defaultPolicies, relaxed, type Policies } from '../utils/rateLimiter/policies.js';
import { createRedisStore } from '../utils/rateLimiter/redisStore.js';
import { createResilientStore } from '../utils/rateLimiter/resilientStore.js';
import type { RateLimitStore } from '../utils/rateLimiter/types.js';
import { createCircuitBreaker } from '../utils/resilience/circuitBreaker.js';
import { prisma } from './db.js';
import type { Redis } from 'ioredis';

import { createCacheRedis, createLimiterRedis } from './redis.js';

// Send real email only when Gmail is set up.
const mailer = GMAIL_SENDER_REFRESH_TOKEN
  ? gmailMailer({
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      refreshToken: GMAIL_SENDER_REFRESH_TOKEN,
      sender: GMAIL_SENDER_EMAIL,
    })
  : consoleMailer;

export type RateLimitDeps = { store: RateLimitStore; policies: Policies };

export type AppDeps = AdminDeps &
  AuthDeps &
  EventDeps &
  BookingDeps &
  JobDeps & {
    rateLimits: RateLimitDeps;
    trustProxy: number; // proxies in front of the API (TRUST_PROXY)
    // What /api/health/ready asks; the queue's check comes from `jobs`.
    health: ReadinessChecks;
    // From startJobs: where requests add jobs, the dashboard's queues and
    // the queue's ping. Without it, auth emails run in the request.
    jobs?: StartedJobs;
    // Closes the rate-limit and cache connections, on shutdown.
    close?: () => Promise<void>;
  };

// Redis behind a circuit breaker, with memory as the fallback; memory alone
// when there is no Redis (backend/rate-limiting §4).
const rateLimitStoreOn = (redis: Redis | null): RateLimitStore =>
  redis
    ? createResilientStore({
        primary: createRedisStore(redis),
        fallback: createMemoryStore(),
        breaker: createCircuitBreaker({ name: 'rate limiter' }),
      })
    : createMemoryStore();

export const createRateLimitStore = (redisUrl: string): RateLimitStore =>
  rateLimitStoreOn(redisUrl ? createLimiterRedis(redisUrl) : null);

// Redis behind its own circuit breaker; no cache at all when there is no
// cache Redis (backend/caching §5).
const cacheOn = (redis: Redis | null): Cache =>
  redis ? createRedisCache({ redis, breaker: createCircuitBreaker({ name: 'cache' }) }) : noCache;

export const createCache = (cacheUrl: string): Cache =>
  cacheOn(cacheUrl ? createCacheRedis(cacheUrl) : null);

// The API tests make many requests from one address, so under test every
// limit is 1,000 times higher; the tests of the limits pass their own.
const policies = NODE_ENV === 'test' ? relaxed(defaultPolicies, 1000) : defaultPolicies;

// What the relay and the email workers need, and nothing else, so
// `pnpm worker` opens no rate-limit or cache connection.
export const createJobDeps = (): JobDeps => ({
  outbox: prismaOutboxRepository(prisma),
  notifications: prismaNotificationRepository(prisma),
  sentEmails: prismaSentEmailRepository(prisma),
  users: prismaUserRepository(prisma),
  links: prismaVerificationLinkRepository(prisma),
  maintenance: prismaMaintenanceRepository(prisma),
  mailer,
  clock: systemClock,
  outboxSignal: createOutboxSignal(),
});

// The real implementations. Tests can pass their own instead. The booking
// and event repositories wake the relay through the same signal.
export const createDeps = (): AppDeps => {
  const jobs = createJobDeps();
  const limiterRedis = REDIS_URL ? createLimiterRedis(REDIS_URL) : null;
  const cacheRedis = REDIS_CACHE_URL ? createCacheRedis(REDIS_CACHE_URL) : null;
  return {
    ...jobs,
    users: prismaUserRepository(prisma),
    sessions: prismaSessionRepository(prisma),
    links: prismaVerificationLinkRepository(prisma),
    events: prismaEventRepository(prisma, jobs.outboxSignal),
    admin: prismaAdminRepository(prisma),
    bookings: prismaBookingRepository(prisma, jobs.outboxSignal),
    hasher: bcryptHasher,
    mailer,
    google: googleVerifier(GOOGLE_CLIENT_ID),
    clock: systemClock,
    cache: cacheOn(cacheRedis),
    rateLimits: { store: rateLimitStoreOn(limiterRedis), policies },
    trustProxy: TRUST_PROXY,
    health: {
      database: () => prisma.$queryRaw`SELECT 1`,
      redis: limiterRedis && (() => limiterRedis.ping()),
      cache: cacheRedis && (() => cacheRedis.ping()),
      queue: null,
    },
    async close() {
      limiterRedis?.disconnect();
      cacheRedis?.disconnect();
    },
  };
};
