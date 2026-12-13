import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import type { Mail } from '../../src/utils/email/mailer.js';
import { createMemoryStore } from '../../src/utils/rateLimiter/memoryStore.js';
import { defaultPolicies, relaxed } from '../../src/utils/rateLimiter/policies.js';

// X5, U1: a user changes their name and their password.
const outbox: Mail[] = [];
const base = {
  ...createDeps(),
  mailer: {
    send: async (mail: Mail) => {
      outbox.push(mail);
    },
  },
  google: {
    verify: async (credential: string) =>
      credential === 'good'
        ? { googleId: 'g-1', email: 'ravi@example.com', name: 'Ravi Kumar' }
        : null,
  },
};
// The real limit on password changes, and room for everything else.
const appWithLimits = () =>
  createApp({
    ...base,
    rateLimits: {
      store: createMemoryStore(),
      policies: relaxed(defaultPolicies, 1000, ['password-change']),
    },
  });
let app = appWithLimits();

const EMAIL = 'asha@example.com';
const OLD = 'secret123';
const NEW = 'brand-new-secret';

const logIn = async (password = OLD) => {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: EMAIL, password }).expect(200);
  return agent;
};

const change = (agent: ReturnType<typeof request.agent>, currentPassword = OLD, password = NEW) =>
  agent.post('/api/auth/password/change').send({ currentPassword, password });

beforeEach(async () => {
  outbox.length = 0;
  await prisma.user.deleteMany();
  app = appWithLimits();
  await request(app)
    .post('/api/auth/register')
    .send({ name: 'Asha Rao', email: EMAIL, password: OLD, confirmPassword: OLD })
    .expect(201);
  await prisma.user.update({ where: { email: EMAIL }, data: { verified: true } });
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('PATCH /api/auth/me', () => {
  it('returns 401 when not logged in', async () => {
    await request(app).patch('/api/auth/me').send({ name: 'Nobody' }).expect(401);
  });

  it('changes the name, trimmed, and returns the user', async () => {
    const asha = await logIn();

    const res = await asha.patch('/api/auth/me').send({ name: '  Asha K  ' }).expect(200);

    expect(res.body.data).toMatchObject({ name: 'Asha K', email: EMAIL, hasPassword: true });
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect((await asha.get('/api/auth/me').expect(200)).body.data.name).toBe('Asha K');
  });

  it('changes nothing but the name, whatever else is sent', async () => {
    const asha = await logIn();

    await asha
      .patch('/api/auth/me')
      .send({ name: 'Asha K', role: 'ADMIN', email: 'other@example.com', verified: false })
      .expect(200);

    const saved = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(saved).toMatchObject({ name: 'Asha K', role: 'USER', verified: true });
  });

  it.each([{}, { name: '   ' }, { name: 'a'.repeat(101) }])('returns 400 for %j', async (body) => {
    const asha = await logIn();

    const res = await asha.patch('/api/auth/me').send(body).expect(400);

    expect(res.body.errors[0].field).toBe('name');
  });
});

describe('POST /api/auth/password/change', () => {
  it('returns 401 when not logged in', async () => {
    await request(app)
      .post('/api/auth/password/change')
      .send({ currentPassword: OLD, password: NEW })
      .expect(401);
  });

  it('replaces the password', async () => {
    const asha = await logIn();

    await change(asha).expect(200);

    await request(app).post('/api/auth/login').send({ email: EMAIL, password: OLD }).expect(401);
    await logIn(NEW);
  });

  it('keeps this device logged in', async () => {
    const asha = await logIn();

    await change(asha).expect(200);

    await asha.get('/api/auth/me').expect(200);
    await asha.post('/api/auth/refresh').expect(200);
  });

  // The access token is still signed and in date, but its session is gone.
  it('logs out every other device at once', async () => {
    const asha = await logIn();
    const phone = await logIn();

    await change(asha).expect(200);

    await phone.get('/api/auth/me').expect(401);
    await phone.post('/api/auth/refresh').expect(401);
    expect(await prisma.session.count()).toBe(1);
  });

  it('deletes the unused reset links', async () => {
    const asha = await logIn();
    await request(app).post('/api/auth/password/forgot').send({ email: EMAIL }).expect(200);
    const token = outbox.at(-1)!.text.match(/[a-f0-9]{64}/)![0];

    await change(asha).expect(200);

    await request(app)
      .post(`/api/auth/password/reset/${token}`)
      .send({ password: 'from-the-old-link' })
      .expect(400);
    await logIn(NEW);
  });

  it('refuses a wrong current password under that field, and changes nothing', async () => {
    const asha = await logIn();
    const phone = await logIn();

    const res = await change(asha, 'not-my-password').expect(400);

    expect(res.body.errors).toEqual([
      expect.objectContaining({ field: 'currentPassword', message: 'Wrong current password' }),
    ]);
    await phone.get('/api/auth/me').expect(200);
    await logIn(OLD);
  });

  it.each([
    ['a short new password', { currentPassword: OLD, password: 'short' }, 'password'],
    ['no current password', { password: NEW }, 'currentPassword'],
  ])('returns 400 for %s', async (_case, body, field) => {
    const asha = await logIn();

    const res = await asha.post('/api/auth/password/change').send(body).expect(400);

    expect(res.body.errors[0].field).toBe(field);
  });

  it('tells a Google-only account to use Forgot password', async () => {
    const ravi = request.agent(app);
    const login = await ravi.post('/api/auth/google').send({ credential: 'good' }).expect(200);
    expect(login.body.data.hasPassword).toBe(false);

    const res = await change(ravi, 'anything').expect(400);

    expect(res.body.errors[0].message).toBe(
      'This account has no password. Use Forgot password to set one.',
    );
  });

  it('allows 5 tries in 15 minutes, then 429 even for the right password', async () => {
    const asha = await logIn();
    for (let attempt = 1; attempt <= 5; attempt++) await change(asha, 'a-guess-123').expect(400);

    const res = await change(asha).expect(429);

    expect(res.body.errors[0].code).toBe('RATE_LIMITED');
    await logIn(OLD); // nothing changed
  });

  it('forgets the wrong tries after a change that works', async () => {
    const asha = await logIn();
    for (let attempt = 1; attempt <= 4; attempt++) await change(asha, 'a-guess-123').expect(400);
    await change(asha).expect(200);

    await change(asha, 'a-guess-123').expect(400);
  });
});
