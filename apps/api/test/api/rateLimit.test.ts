import { createHash } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { createLimiterRedis } from '../../src/config/redis.js';
import { bcryptHasher } from '../../src/utils/auth/password.js';
import { createCircuitBreaker } from '../../src/utils/resilience/circuitBreaker.js';
import { createMemoryStore } from '../../src/utils/rateLimiter/memoryStore.js';
import {
  defaultPolicies,
  type Policies,
  type PolicyName,
} from '../../src/utils/rateLimiter/policies.js';
import { createRedisStore } from '../../src/utils/rateLimiter/redisStore.js';
import { createResilientStore } from '../../src/utils/rateLimiter/resilientStore.js';
import type { RateLimitStore } from '../../src/utils/rateLimiter/types.js';

// backend/rate-limiting §2: every row of the policy table, on the real routes.
const PASSWORD = 'secret123';
const DAY_MS = 24 * 60 * 60 * 1000;
const sent: unknown[] = [];
const deps = { ...createDeps(), mailer: { send: async (mail: unknown) => void sent.push(mail) } };

// Every policy roomy (1,000) except the ones a test names.
const policies = (limits: Partial<Record<PolicyName, number>> = {}): Policies =>
  Object.fromEntries(
    Object.entries(defaultPolicies).map(([name, policy]) => [
      name,
      { ...policy, limit: limits[name as PolicyName] ?? 1000 },
    ]),
  ) as Policies;

const appWith = (
  limits: Partial<Record<PolicyName, number>> = {},
  { store = createMemoryStore() as RateLimitStore, trustProxy = 0 } = {},
) => createApp({ ...deps, rateLimits: { store, policies: policies(limits) }, trustProxy });

// Users are made in the database and logged in on an app with no tight
// limits, so setting up never uses up the limit under test.
const setupApp = appWith();
const makeUser = async (name: string, role: 'USER' | 'ADMIN' = 'USER') =>
  prisma.user.create({
    data: {
      name,
      email: `${name}@example.com`,
      passwordHash: await bcryptHasher.hash(PASSWORD),
      verified: true,
      role,
    },
  });
const cookiesOf = async (name: string) => {
  const res = await request(setupApp)
    .post('/api/auth/login')
    .send({ email: `${name}@example.com`, password: PASSWORD })
    .expect(200);
  return res.headers['set-cookie'] as unknown as string[];
};
const insertEvent = () =>
  prisma.event.create({
    data: {
      code: `EVENT-${Math.random().toString(36).slice(2, 8)}`,
      name: 'Rock Night',
      venue: 'Palace Grounds',
      category: 'concert',
      startsAt: new Date(Date.now() + 30 * DAY_MS),
      price: 50000,
      seatsAvailable: 100,
    },
  });
const newEvent = () => ({
  code: `NEW-${Math.random().toString(36).slice(2, 8)}`,
  name: 'Jazz Evening',
  venue: 'Town Hall',
  category: 'concert',
  startsAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
  price: 0,
  seatsAvailable: 10,
});

const login = (app: ReturnType<typeof appWith>, email: string, password = 'wrong-pass') =>
  request(app).post('/api/auth/login').send({ email, password });

// Sends `count` requests one after the other and returns their statuses.
const statuses = async (count: number, send: (n: number) => request.Test) => {
  const result: number[] = [];
  for (let n = 0; n < count; n++) result.push((await send(n)).status);
  return result;
};

const expectLimited = (res: request.Response) => {
  expect(res.status).toBe(429);
  expect(res.body.errors[0]).toMatchObject({ code: 'RATE_LIMITED' });
  expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
};

beforeEach(async () => {
  sent.length = 0;
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await makeUser('asha');
  await makeUser('ravi');
  await makeUser('admin', 'ADMIN');
});

afterAll(async () => {
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('each policy guards its routes', () => {
  it('api: every /api route, by IP', async () => {
    const app = appWith({ api: 2 });

    const res = await request(app).get('/api/events');
    await request(app).get('/api/events/search?name=rock');

    expect(res.headers['ratelimit-limit']).toBe('2');
    expectLimited(await request(app).get('/api/events'));
  });

  it('api: never /api/health', async () => {
    const app = appWith({ api: 1 });

    expect(await statuses(5, () => request(app).get('/api/health'))).toEqual([
      200, 200, 200, 200, 200,
    ]);
  });

  it('login: by IP and email', async () => {
    const app = appWith({ login: 2 });

    expect(await statuses(2, () => login(app, 'asha@example.com'))).toEqual([401, 401]);

    expectLimited(await login(app, 'asha@example.com'));
    expect((await login(app, 'ravi@example.com')).status).toBe(401); // another email is not affected
  });

  it('login-ip: by IP, across emails', async () => {
    const app = appWith({ 'login-ip': 2 });

    await login(app, 'asha@example.com');
    await login(app, 'ravi@example.com');

    expectLimited(await login(app, 'meera@example.com'));
  });

  it('register: by IP', async () => {
    const app = appWith({ register: 2 });
    const register = (n: number) =>
      request(app)
        .post('/api/auth/register')
        .send({
          name: 'Meera',
          email: `meera${n}@example.com`,
          password: PASSWORD,
          confirmPassword: PASSWORD,
        });

    expect(await statuses(2, register)).toEqual([201, 201]);

    expectLimited(await register(3));
  });

  it.each([
    ['forgot password', '/api/auth/password/forgot'],
    ['resend activation', '/api/auth/verify/resend'],
  ])('email-send-ip: %s, by IP, across emails', async (_case, path) => {
    const app = appWith({ 'email-send-ip': 2 });
    const send = (n: number) =>
      request(app)
        .post(path)
        .send({ email: `who${n}@example.com` });

    expect(await statuses(2, send)).toEqual([200, 200]);

    expectLimited(await send(3));
  });

  it.each([
    ['activation', '/api/auth/verify/no-such-token', {}],
    ['password reset', '/api/auth/password/reset/no-such-token', { password: 'new-secret-1' }],
  ])('token: %s links, by IP', async (_case, path, body) => {
    const app = appWith({ token: 2 });

    await request(app).post(path).send(body);
    await request(app).post(path).send(body);

    expectLimited(await request(app).post(path).send(body));
  });

  it('google: by IP', async () => {
    const app = appWith({ google: 2 });
    const google = () => request(app).post('/api/auth/google').send({ credential: 'not-a-token' });

    await google();
    await google();

    expectLimited(await google());
  });

  it('refresh: by IP', async () => {
    const app = appWith({ refresh: 2 });

    await request(app).post('/api/auth/refresh');
    await request(app).post('/api/auth/refresh');

    expectLimited(await request(app).post('/api/auth/refresh'));
  });

  it('booking: booking and cancelling, by user', async () => {
    const app = appWith({ booking: 2 });
    const asha = await cookiesOf('asha');
    const ravi = await cookiesOf('ravi');
    const event = await insertEvent();

    const booked = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Cookie', asha)
      .send({ tickets: 1 })
      .expect(201);
    await request(app)
      .post(`/api/bookings/${booked.body.data.id}/cancel`)
      .set('Cookie', asha)
      .expect(200);

    expectLimited(
      await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', asha)
        .send({ tickets: 1 }),
    );
    await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Cookie', ravi)
      .send({ tickets: 1 })
      .expect(201);
  });

  it('booking: a repeat with the same Idempotency-Key counts too', async () => {
    const app = appWith({ booking: 2 });
    const asha = await cookiesOf('asha');
    const event = await insertEvent();
    const book = () =>
      request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', asha)
        .set('Idempotency-Key', 'key-1')
        .send({ tickets: 1 });

    expect(await statuses(2, book)).toEqual([201, 200]);

    expectLimited(await book());
  });

  it('admin-write: create, edit, add seats and delete, by user', async () => {
    const app = appWith({ 'admin-write': 4 });
    const admin = await cookiesOf('admin');
    const event = await insertEvent();

    const created = await request(app)
      .post('/api/events')
      .set('Cookie', admin)
      .send(newEvent())
      .expect(201);
    await request(app)
      .put(`/api/events/${event.id}`)
      .set('Cookie', admin)
      .send(newEvent())
      .expect(200);
    await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set('Cookie', admin)
      .send({ seats: 5 })
      .expect(200);
    await request(app)
      .delete(`/api/events/${created.body.data.id}`)
      .set('Cookie', admin)
      .expect(200);

    expectLimited(await request(app).post('/api/events').set('Cookie', admin).send(newEvent()));
  });

  it('admin-write: an admin booking is not an admin write', async () => {
    const app = appWith({ 'admin-write': 1 });
    const admin = await cookiesOf('admin');
    const event = await insertEvent();

    const book = () =>
      request(app).post(`/api/events/${event.id}/book`).set('Cookie', admin).send({ tickets: 1 });

    expect(await statuses(3, book)).toEqual([201, 201, 201]);
  });

  it('the headers show the limit closest to its end', async () => {
    const app = appWith({ login: 5, 'login-ip': 30, api: 300 });

    const res = await login(app, 'asha@example.com');

    expect(res.headers['ratelimit-limit']).toBe('5');
    expect(res.headers['ratelimit-remaining']).toBe('4');
  });
});

describe('the rules around the policies', () => {
  it('a successful login clears the login key', async () => {
    const app = appWith({ login: 2 });

    const result = await statuses(4, (n) =>
      login(app, 'asha@example.com', n === 1 ? PASSWORD : 'wrong-pass'),
    );

    expect(result).toEqual([401, 200, 401, 401]);
    expectLimited(await login(app, 'asha@example.com'));
  });

  it('a successful login does not clear login-ip', async () => {
    const app = appWith({ 'login-ip': 3 });

    await login(app, 'asha@example.com');
    await login(app, 'asha@example.com', PASSWORD);
    await login(app, 'asha@example.com');

    expectLimited(await login(app, 'asha@example.com', PASSWORD));
  });

  it('treats an email the same however it is typed', async () => {
    const app = appWith({ login: 2 });

    await login(app, 'asha@example.com');
    await login(app, '  ASHA@Example.com ');

    expectLimited(await login(app, 'Asha@example.com'));
  });

  it('stores a hash of the email in the key, never the email', async () => {
    const keys: string[] = [];
    const memory = createMemoryStore();
    const recording: RateLimitStore = {
      hit: (key, policy) => {
        keys.push(`${policy.name} ${key}`);
        return memory.hit(key, policy);
      },
      reset: (key, policy) => memory.reset(key, policy),
    };
    const app = appWith({}, { store: recording });

    await login(app, 'Asha@Example.com');
    await request(app).post('/api/auth/password/forgot').send({ email: 'asha@example.com' });

    const hash = createHash('sha256').update('asha@example.com').digest('hex');
    expect(keys.some((key) => key.includes('asha'))).toBe(false);
    expect(keys.filter((key) => key.includes(hash)).map((key) => key.split(' ')[0])).toEqual([
      'login',
      'email-send',
    ]);
  });

  it('counts requests that fail validation too', async () => {
    const app = appWith({ login: 2 });
    const noPassword = () =>
      request(app).post('/api/auth/login').send({ email: 'asha@example.com' });

    expect(await statuses(2, noPassword)).toEqual([400, 400]);

    expectLimited(await login(app, 'asha@example.com', PASSWORD));
  });

  // A 429 here would tell an attacker the email was tried before; the route
  // already gives one reply whether or not the account exists.
  it.each([
    ['an account', 'asha@example.com', 2],
    ['no account', 'nobody@example.com', 0],
  ])(
    'email-send gives the same reply when limited, for %s, and sends nothing more',
    async (_case, email, emails) => {
      const app = appWith({ 'email-send': 2 });
      const forgot = () => request(app).post('/api/auth/password/forgot').send({ email });

      const replies = [];
      for (let n = 0; n < 4; n++) replies.push(await forgot());

      expect(replies.map((res) => res.status)).toEqual([200, 200, 200, 200]);
      expect(new Set(replies.map((res) => JSON.stringify(res.body))).size).toBe(1);
      expect(sent).toHaveLength(emails);
    },
  );

  it('email-send is per email: another address is not affected', async () => {
    const app = appWith({ 'email-send': 1 });

    await request(app).post('/api/auth/password/forgot').send({ email: 'asha@example.com' });
    await request(app).post('/api/auth/password/forgot').send({ email: 'asha@example.com' });
    await request(app).post('/api/auth/password/forgot').send({ email: 'ravi@example.com' });

    expect(sent).toHaveLength(2); // one for asha, one for ravi
  });
});

describe('the client is the real user, not the proxy', () => {
  const fromIp = (app: ReturnType<typeof appWith>, ip: string) =>
    login(app, `${ip}@example.com`).set('X-Forwarded-For', ip);

  it('with one proxy trusted, each forwarded address has its own limit', async () => {
    const app = appWith({ 'login-ip': 1 }, { trustProxy: 1 });

    expect((await fromIp(app, '203.0.113.1')).status).toBe(401);
    expect((await fromIp(app, '203.0.113.2')).status).toBe(401);
  });

  it('with no proxy trusted, a client cannot pick its address with X-Forwarded-For', async () => {
    const app = appWith({ 'login-ip': 1 }, { trustProxy: 0 });

    await fromIp(app, '203.0.113.1');

    expectLimited(await fromIp(app, '203.0.113.2'));
  });
});

describe('when Redis cannot be reached', () => {
  it('limits still apply, from memory, and replies stay fast', async () => {
    const deadRedis = createLimiterRedis('redis://127.0.0.1:6399'); // nothing listens here
    const store = createResilientStore({
      primary: createRedisStore(deadRedis),
      fallback: createMemoryStore(),
      breaker: createCircuitBreaker({ name: 'rate limiter' }),
    });
    const app = appWith({ login: 2 }, { store });

    const started = Date.now();
    expect(await statuses(2, () => login(app, 'asha@example.com'))).toEqual([401, 401]);
    expectLimited(await login(app, 'asha@example.com'));

    expect(Date.now() - started).toBeLessThan(3000);
    deadRedis.disconnect();
  });
});
