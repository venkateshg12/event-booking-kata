import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { PermanentJobError } from '../../src/jobs/errors.js';
import { createBullJobQueue } from '../../src/jobs/jobQueue.js';
import { createRelay } from '../../src/jobs/outbox/relay.js';
import { createProcessors, type Processors } from '../../src/jobs/processors/index.js';
import { startWorkers } from '../../src/jobs/workers.js';
import { prismaNotificationRepository } from '../../src/repositories/notification.repository.js';
import { prismaOutboxRepository } from '../../src/repositories/outbox.repository.js';
import { prismaSentEmailRepository } from '../../src/repositories/sentEmail.repository.js';
import type { Mail } from '../../src/utils/email/mailer.js';

// The real queues and workers on the test Redis, database 4 (backend/background-jobs
// §10). Retries wait 10 ms here instead of seconds.
const url = new URL(process.env.TEST_REDIS_URL!);
url.pathname = '/4';
const REDIS_URL = url.toString();
const PREFIX = 'test-bull';
const UNREACHABLE = 'redis://localhost:6399';
const DAY_MS = 24 * 60 * 60 * 1000;

let redis: Redis;
const closers: (() => Promise<void>)[] = [];
const later = <T extends { close: () => Promise<void> }>(thing: T) => {
  closers.push(() => thing.close());
  return thing;
};

const inspect = (name: 'notifications' | 'email') =>
  later(new Queue(name, { connection: { url: REDIS_URL }, prefix: PREFIX }));

// Processors that only record what they were given.
const recording = (handle: Processors['email.send'] = async () => {}) => {
  const seen: { name: string; payload: unknown; id: string }[] = [];
  const wrap =
    (name: keyof Processors): Processors[keyof Processors] =>
    async (payload, job) => {
      seen.push({ name, payload, id: job.id });
      if (name === 'email.send') await handle(payload, job);
    };
  const processors: Processors = {
    'booking.confirmed': wrap('booking.confirmed'),
    'booking.cancelled': wrap('booking.cancelled'),
    'event.cancelled': wrap('event.cancelled'),
    'email.send': wrap('email.send'),
  };
  return { seen, processors };
};

const queueOn = (redisUrl: string) =>
  later(createBullJobQueue({ redisUrl, prefix: PREFIX, backoffDelayMs: 10 }));

const workersFor = (processors: Processors) =>
  later(startWorkers({ redisUrl: REDIS_URL, prefix: PREFIX, processors, log: () => {} }));

beforeAll(() => {
  redis = new Redis(REDIS_URL);
});
beforeEach(async () => {
  await redis.flushdb();
  await prisma.outboxMessage.deleteMany();
});
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
afterAll(async () => {
  await prisma.outboxMessage.deleteMany();
  await prisma.sentEmail.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.session.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
  await redis.quit();
});

describe('BullMQ queue and workers', () => {
  it('runs a job added to the queue, with its payload and id', async () => {
    const { seen, processors } = recording();
    workersFor(processors);

    await queueOn(REDIS_URL).add('booking.confirmed', { bookingId: 'b1' }, { jobId: 'row-1' });

    await vi.waitFor(() =>
      expect(seen).toEqual([
        { name: 'booking.confirmed', payload: { bookingId: 'b1' }, id: 'row-1' },
      ]),
    );
  });

  it('ignores a job id it already has', async () => {
    const queue = queueOn(REDIS_URL);

    await queue.add(
      'email.send',
      { template: 'booking.confirmed', bookingId: 'b1' },
      { jobId: 'same' },
    );
    await queue.add(
      'email.send',
      { template: 'booking.confirmed', bookingId: 'b1' },
      { jobId: 'same' },
    );

    expect(await inspect('email').getJobCounts('wait', 'delayed', 'active')).toEqual({
      wait: 1,
      delayed: 0,
      active: 0,
    });
  });

  it('retries a temporary failure, then succeeds', async () => {
    let calls = 0;
    const { processors } = recording(async () => {
      calls += 1;
      if (calls === 1) throw new Error('Gmail is down');
    });
    workersFor(processors);

    await queueOn(REDIS_URL).add(
      'email.send',
      { template: 'booking.confirmed', bookingId: 'b1' },
      { jobId: 'retry-me' },
    );

    await vi.waitFor(
      async () =>
        expect(await inspect('email').getJobCounts('completed')).toEqual({ completed: 1 }),
      {
        timeout: 5_000,
      },
    );
    expect(calls).toBe(2);
  });

  it('does not retry a permanent failure', async () => {
    let calls = 0;
    const { processors } = recording(async () => {
      calls += 1;
      throw new PermanentJobError('Bad address');
    });
    workersFor(processors);

    await queueOn(REDIS_URL).add(
      'email.send',
      { template: 'booking.confirmed', bookingId: 'b1' },
      { jobId: 'bad' },
    );

    await vi.waitFor(
      async () => expect(await inspect('email').getJobCounts('failed')).toEqual({ failed: 1 }),
      {
        timeout: 5_000,
      },
    );
    expect(calls).toBe(1);
  });

  it('fails at once while Redis cannot be reached, so the relay can back off', async () => {
    const started = Date.now();

    await expect(
      queueOn(UNREACHABLE).add('booking.confirmed', { bookingId: 'b1' }, { jobId: 'row-1' }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('two relays at once', () => {
  it('add each outbox row to the queue exactly once', async () => {
    for (let n = 0; n < 60; n++) {
      await prisma.outboxMessage.create({
        data: {
          type: 'booking.confirmed',
          payload: { bookingId: `b${n}` },
          availableAt: new Date(0),
        },
      });
    }
    const real = queueOn(REDIS_URL);
    let adds = 0;
    const counted = {
      add: (...args: Parameters<typeof real.add>) => {
        adds += 1;
        return real.add(...args);
      },
    };
    const outbox = prismaOutboxRepository(prisma);
    const relays = [
      createRelay({ outbox, queue: counted }),
      createRelay({ outbox, queue: counted }),
    ];

    for (let round = 0; round < 3; round++)
      await Promise.all(relays.map((relay) => relay.runOnce()));

    expect(adds).toBe(60);
    expect(await prisma.outboxMessage.count({ where: { status: 'DISPATCHED' } })).toBe(60);
    expect(await inspect('notifications').getJobCounts('wait')).toEqual({ wait: 60 });
  });
});

// "Done when" (backend/background-jobs §11): with Redis stopped, a booking still
// succeeds, and its email arrives once Redis is back.
describe('a booking while Redis is down', () => {
  it('still gets its confirmation email once Redis is back', async () => {
    const sent: Mail[] = [];
    const mailer = { send: async (mail: Mail) => void sent.push(mail) };
    const app = createApp({ ...createDeps(), mailer });
    await prisma.sentEmail.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.session.deleteMany();
    await prisma.event.deleteMany();
    await prisma.user.deleteMany();
    await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Asha Rao',
        email: 'asha@example.com',
        password: 'secret123',
        confirmPassword: 'secret123',
      })
      .expect(201);
    await prisma.user.update({ where: { email: 'asha@example.com' }, data: { verified: true } });
    const asha = request.agent(app);
    await asha
      .post('/api/auth/login')
      .send({ email: 'asha@example.com', password: 'secret123' })
      .expect(200);
    const rock = await prisma.event.create({
      data: {
        code: 'ROCK-1',
        name: 'Rock Night',
        venue: 'Palace Grounds',
        category: 'concert',
        startsAt: new Date(Date.now() + 30 * DAY_MS),
        price: 50000,
        seatsAvailable: 10,
      },
    });
    const outbox = prismaOutboxRepository(prisma);

    // Redis is down: the booking succeeds, the email request waits.
    await asha.post(`/api/events/${rock.id}/book`).send({ tickets: 2 }).expect(201);
    await createRelay({ outbox, queue: queueOn(UNREACHABLE) }).runOnce();
    expect(await prisma.outboxMessage.findFirstOrThrow()).toMatchObject({
      status: 'PENDING',
      attempts: 1,
    });

    // Redis is back.
    const queue = queueOn(REDIS_URL);
    workersFor(
      createProcessors({
        reads: prismaNotificationRepository(prisma),
        sentEmails: prismaSentEmailRepository(prisma),
        mailer,
        now: () => new Date(),
        jobQueue: queue,
      }),
    );
    await createRelay({ outbox, queue, now: () => new Date(Date.now() + 2_000) }).runOnce();

    // Registering sent Asha's activation email through the same mailer, so
    // only the booking emails are counted.
    const confirmations = () =>
      sent.filter(
        (mail) =>
          mail.to === 'asha@example.com' && mail.subject === 'Booking confirmed: Rock Night',
      );
    await vi.waitFor(() => expect(confirmations()).toHaveLength(1), { timeout: 10_000 });
    // And no second one follows.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(confirmations()).toHaveLength(1);
  });
});
