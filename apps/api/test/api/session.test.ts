import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// GET /api/auth/session: what the web app asks when it opens (audit problem
// 20). A guest gets 200 and no user, so a first visit makes no failing
// request. Only an expired access token of a live session gets 401, so the
// app refreshes it; cookies that can never work again are cleared.
const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const account = { name: 'Asha Rao', email: 'asha@example.com', password: 'secret123' };

const loggedIn = async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ ...account, confirmPassword: account.password })
    .expect(201);
  await prisma.user.update({ where: { email: account.email }, data: { verified: true } });
  const agent = request.agent(app);
  await agent
    .post('/api/auth/login')
    .send({ email: account.email, password: account.password })
    .expect(200);
  return agent;
};

// An access token like the real one, 15 minutes old.
const expiredTokenFor = async () => {
  const session = await prisma.session.findFirstOrThrow({ include: { user: true } });
  return jwt.sign(
    {
      userId: session.userId,
      sessionId: session.id,
      role: session.user.role,
      exp: Math.floor(Date.now() / 1000) - 60,
    },
    process.env.JWT_SECRET!,
    { algorithm: 'HS256', audience: 'access' },
  );
};

const setCookies = (res: request.Response) => [res.headers['set-cookie'] ?? []].flat().join('\n');
const clearsBothCookies = (res: request.Response) => {
  const cookies = setCookies(res);
  expect(cookies).toMatch(/accessToken=;.*Expires=Thu, 01 Jan 1970/);
  expect(cookies).toMatch(/refreshToken=;.*Path=\/api\/auth\/refresh/);
};

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('GET /api/auth/session', () => {
  it('answers 200 with no user for a guest, and sets no cookie', async () => {
    const res = await request(app).get('/api/auth/session').expect(200);

    expect(res.body).toMatchObject({ status: 'success', data: { user: null } });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('returns the logged-in user, without the password hash', async () => {
    const agent = await loggedIn();

    const res = await agent.get('/api/auth/session').expect(200);

    expect(res.body.data.user).toMatchObject({
      name: account.name,
      email: account.email,
      role: 'USER',
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('answers 401 TOKEN_EXPIRED for an old access token of a live session, so the app refreshes', async () => {
    await loggedIn();
    const token = await expiredTokenFor();

    const res = await request(app)
      .get('/api/auth/session')
      .set('Cookie', `accessToken=${token}`)
      .expect(401);

    expect(res.body.errors[0].code).toBe('TOKEN_EXPIRED');
  });

  it('answers no user and clears the cookies when the session has ended', async () => {
    await loggedIn();
    const token = await expiredTokenFor();
    await prisma.session.deleteMany(); // logged out elsewhere, or the password was reset

    const res = await request(app)
      .get('/api/auth/session')
      .set('Cookie', `accessToken=${token}`)
      .expect(200);

    expect(res.body.data).toEqual({ user: null });
    clearsBothCookies(res);
  });

  it('answers no user and clears the cookies for a made-up token', async () => {
    const res = await request(app)
      .get('/api/auth/session')
      .set('Cookie', 'accessToken=made-up')
      .expect(200);

    expect(res.body.data).toEqual({ user: null });
    clearsBothCookies(res);
  });

  it('leaves /me as it was: 401 without a cookie', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });
});
