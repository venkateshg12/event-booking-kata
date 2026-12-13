import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { startJobs } from '../../src/jobs/start.js';
import type { Mail } from '../../src/utils/email/mailer.js';
import { createFakeJobDeps } from '../fakes/job.fakes.js';

// J5 to J7 on the real queues, test Redis database 4: auth emails, the
// cleanup schedule, the dashboard and readiness.
const url = new URL(process.env.TEST_REDIS_URL!);
url.pathname = '/4';
const REDIS_URL = url.toString();
const PREFIX = 'test-bull';
const UNREACHABLE = 'redis://localhost:6399';
const quiet = () => {};

const DASHBOARD_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'self'; " +
  "form-action 'self'; frame-ancestors 'none'";

let redis: Redis;
const closers: (() => Promise<void>)[] = [];
const later = <T extends { stop?: () => Promise<void>; close?: () => Promise<void> }>(thing: T) => {
  closers.push(() => (thing.stop ?? thing.close)!.call(thing));
  return thing;
};
// Every key and value in the database, as one string.
const everythingInRedis = async () => {
  const parts: unknown[] = [];
  for (const key of await redis.keys('*')) {
    const type = await redis.type(key);
    const value =
      type === 'hash'
        ? await redis.hgetall(key)
        : type === 'list'
          ? await redis.lrange(key, 0, -1)
          : type === 'set'
            ? await redis.smembers(key)
            : type === 'zset'
              ? await redis.zrange(key, 0, -1)
              : type === 'stream'
                ? await redis.xrange(key, '-', '+')
                : await redis.get(key);
    parts.push(key, value);
  }
  return JSON.stringify(parts);
};
const inspect = (name: 'email' | 'maintenance') =>
  later(new Queue(name, { connection: { url: REDIS_URL }, prefix: PREFIX }));

beforeAll(() => {
  redis = new Redis(REDIS_URL);
});
beforeEach(async () => {
  await redis.flushdb();
  // Emails other test files still owe would queue ahead of these ones: the
  // email queue sends two a second.
  await prisma.outboxMessage.deleteMany();
  await prisma.user.deleteMany();
});
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});
afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.sentEmail.deleteMany();
  await prisma.$disconnect();
  await redis.quit();
});

// The app with its jobs on the test Redis, and every email kept.
const appWithJobs = () => {
  const sent: Mail[] = [];
  const deps = { ...createDeps(), mailer: { send: async (mail: Mail) => void sent.push(mail) } };
  const jobs = later(startJobs(deps, { redisUrl: REDIS_URL, prefix: PREFIX, log: quiet }));
  return { app: createApp({ ...deps, jobs }), sent };
};

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

describe('auth emails on the real queue (J5)', () => {
  it('sends the activation email, and its link works', async () => {
    const { app, sent } = appWithJobs();

    await request(app).post('/api/auth/register').send(account).expect(201);

    await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 5_000 });
    expect(sent[0]).toMatchObject({ to: account.email, subject: 'Activate your account' });
    const token = sent[0]!.text.match(/[a-f0-9]{64}/)![0];
    await request(app).post(`/api/auth/verify/${token}`).expect(200);
  });

  it('keeps no token in Redis: the job holds the user id only', async () => {
    const { app, sent } = appWithJobs();

    const { body } = await request(app).post('/api/auth/register').send(account).expect(201);
    await vi.waitFor(() => expect(sent).toHaveLength(1), { timeout: 5_000 });

    // The email goes out a moment before BullMQ marks its job completed.
    // Looked up by user, so a job left over from the test before is not taken for it.
    const job = await vi.waitFor(
      async () => {
        const completed = await inspect('email').getJobs(['completed']);
        const mine = completed.find((done) => done.data.userId === body.data.id);
        expect(mine).toBeDefined();
        return mine;
      },
      { timeout: 5_000 },
    );
    expect(job!.name).toBe('auth.activation');
    expect(job!.data).toEqual({ userId: body.data.id });
    const token = sent[0]!.text.match(/[a-f0-9]{64}/)![0];
    expect(await everythingInRedis()).not.toContain(token);
  });
});

describe('the nightly cleanup (J6)', () => {
  it('is scheduled once at 03:00 UTC, however many processes start', async () => {
    later(startJobs(createFakeJobDeps().deps, { redisUrl: REDIS_URL, prefix: PREFIX, log: quiet }));
    later(startJobs(createFakeJobDeps().deps, { redisUrl: REDIS_URL, prefix: PREFIX, log: quiet }));

    await vi.waitFor(async () => {
      const schedulers = await inspect('maintenance').getJobSchedulers();
      expect(schedulers).toEqual([
        expect.objectContaining({ key: 'maintenance.cleanup', pattern: '0 3 * * *', tz: 'UTC' }),
      ]);
    });
  });

  it('runs once at startup, even when two processes start', async () => {
    const first = createFakeJobDeps();
    const second = createFakeJobDeps();
    later(startJobs(first.deps, { redisUrl: REDIS_URL, prefix: PREFIX, log: quiet }));
    later(startJobs(second.deps, { redisUrl: REDIS_URL, prefix: PREFIX, log: quiet }));

    await vi.waitFor(() =>
      expect(first.cleanups.length + second.cleanups.length).toBeGreaterThan(0),
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(first.cleanups.length + second.cleanups.length).toBe(1);
  });
});

describe('the job dashboard (J7)', () => {
  const loggedInAs = async (app: ReturnType<typeof createApp>, role: 'USER' | 'ADMIN') => {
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

  it('shows the dashboard page to an admin, with its own CSP', async () => {
    const { app } = appWithJobs();
    const admin = await loggedInAs(app, 'ADMIN');

    const response = await admin.get('/api/admin/queues').expect(200);

    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('<div id="root">');
    expect(response.headers['content-security-policy']).toBe(DASHBOARD_CSP);
  });

  it('lists the three queues to an admin', async () => {
    const { app } = appWithJobs();
    const admin = await loggedInAs(app, 'ADMIN');

    const response = await admin.get('/api/admin/queues/api/queues').expect(200);

    const names = response.body.queues.map((queue: { name: string }) => queue.name);
    expect(names.sort()).toEqual(['email', 'maintenance', 'notifications']);
  });

  it('refuses a user', async () => {
    const { app } = appWithJobs();
    const user = await loggedInAs(app, 'USER');

    await user.get('/api/admin/queues').expect(403);
    await user.get('/api/admin/queues/api/queues').expect(403);
  });

  it('lets an admin retry failed jobs', async () => {
    const { app } = appWithJobs();
    const admin = await loggedInAs(app, 'ADMIN');

    await admin.put('/api/admin/queues/api/queues/email/retry/failed').expect(200);
  });

  it('refuses every other action, so nobody can empty a queue by accident', async () => {
    const { app } = appWithJobs();
    const admin = await loggedInAs(app, 'ADMIN');
    const base = '/api/admin/queues/api/queues/email';

    await admin.post(`${base}/obliterate`).expect(403);
    await admin.put(`${base}/empty`).expect(403);
    await admin.put(`${base}/pause`).expect(403);
    await admin.put(`${base}/clean/completed`).expect(403);
    await admin.post(`${base}/add`).send({ name: 'email.send', data: {} }).expect(403);
    await admin.patch(`${base}/some-job/update-data`).send({ data: {} }).expect(403);
    await admin.put(`${base}/some-job/clean`).expect(403);
  });

  it('keeps the strict CSP on every other reply', async () => {
    const { app } = appWithJobs();

    const response = await request(app).get('/api/health').expect(200);

    expect(response.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
  });
});

describe('readiness with the queue (J7)', () => {
  it('reports the queue up when Redis answers', async () => {
    const { app } = appWithJobs();

    const response = await request(app).get('/api/health/ready').expect(200);

    expect(response.body.checks.queue).toBe('up');
  });

  it('reports the queue down, and still answers 200, when Redis is unreachable', async () => {
    const deps = createDeps();
    const jobs = later(startJobs(deps, { redisUrl: UNREACHABLE, prefix: PREFIX, log: quiet }));

    const response = await request(createApp({ ...deps, jobs })).get('/api/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'degraded', checks: { queue: 'down' } });
  });
});
