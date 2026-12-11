import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// A silent mailer, so tests don't print emails.
const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: account.email, password: account.password };

const register = (body: object = account) => request(app).post('/api/auth/register').send(body);

// Registers and activates, as if the user clicked the email link.
const registerActive = async () => {
  await register().expect(201);
  await prisma.user.updateMany({ data: { verified: true } });
};

// An agent keeps cookies between requests, like a browser does.
const loggedIn = async () => {
  await registerActive();
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send(credentials).expect(200);
  return agent;
};

const cookieFrom = (res: request.Response, name: string) =>
  String(res.headers['set-cookie']).match(new RegExp(`${name}=[^;]+`))?.[0] ?? '';

beforeEach(async () => {
  // Sessions are deleted together with their user.
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/register', () => {
  it('returns 201 with the user in the envelope and no password', async () => {
    const res = await register().expect(201);

    expect(res.body).toMatchObject({
      status: 'success',
      data: { name: account.name, email: account.email, role: 'USER' },
    });
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('stores a bcrypt hash in the database, not the password', async () => {
    await register().expect(201);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: account.email } });
    expect(user.passwordHash).not.toBe(account.password);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('ignores a role sent by the client', async () => {
    const res = await register({ ...account, role: 'ADMIN' }).expect(201);

    expect(res.body.data.role).toBe('USER');
  });

  it('returns 400 with a field error for each invalid field', async () => {
    const res = await register({ email: 'nope' }).expect(400);

    expect(res.body).toMatchObject({ status: 'error', data: null });
    const fields = res.body.errors.map((error: { field: string }) => error.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password', 'name']));
  });

  it('returns 400 for a body that is not valid JSON', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400);

    expect(res.body.status).toBe('error');
  });

  it('returns 409 for an email that is already registered, ignoring case', async () => {
    await register().expect(201);

    const res = await register({ ...account, email: 'ASHA@example.com' }).expect(409);

    expect(res.body.errors[0].message).toBe('Email is already registered');
  });

  it('returns 409, not 500, when the same email registers twice at the same moment', async () => {
    // Two requests at once both pass the "email taken?" check before either
    // inserts. Racing real requests is timing-dependent, so the lookup here
    // always says "free" and only the database's unique index can catch it.
    const deps = createDeps();
    const racingApp = createApp({
      ...deps,
      users: { ...deps.users, findByEmail: async () => null },
    });
    const racingRegister = () => request(racingApp).post('/api/auth/register').send(account);

    await racingRegister().expect(201);
    const res = await racingRegister().expect(409);

    expect(res.body.errors[0].message).toBe('Email is already registered');
  });
});

describe('POST /api/auth/login', () => {
  it('returns the user and sets both cookies as httpOnly and SameSite=Lax', async () => {
    await registerActive();

    const res = await request(app).post('/api/auth/login').send(credentials).expect(200);

    expect(res.body.data).toMatchObject({ email: account.email, role: 'USER' });
    expect(res.body.data).not.toHaveProperty('passwordHash');
    const cookies = [res.headers['set-cookie']].flat().map(String);
    const access = cookies.find((cookie) => cookie.startsWith('accessToken='));
    const refresh = cookies.find((cookie) => cookie.startsWith('refreshToken='));
    expect(access).toMatch(/HttpOnly/);
    expect(access).toMatch(/SameSite=Lax/);
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toMatch(/Path=\/api\/auth\/refresh/);
  });

  it('stores a session in the database', async () => {
    await loggedIn();

    expect(await prisma.session.count()).toBe(1);
  });

  it.each([
    ['wrong password', { ...credentials, password: 'wrong-pass' }],
    ['unknown email', { ...credentials, email: 'who@example.com' }],
  ])('returns 401 "Invalid email or password" for a %s', async (_case, body) => {
    await register().expect(201);

    const res = await request(app).post('/api/auth/login').send(body).expect(401);

    expect(res.body.errors[0].message).toBe('Invalid email or password');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('GET /api/auth/me', () => {
  it('returns the logged-in user', async () => {
    const agent = await loggedIn();

    const res = await agent.get('/api/auth/me').expect(200);

    expect(res.body.data.email).toBe(account.email);
  });

  it('returns 401 without a cookie', async () => {
    const res = await request(app).get('/api/auth/me').expect(401);

    expect(res.body.status).toBe('error');
  });

  it('returns 401 for a made-up token', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'accessToken=made-up').expect(401);
  });
});

describe('POST /api/auth/refresh', () => {
  it('replaces both cookies and keeps the user logged in', async () => {
    const agent = await loggedIn();

    const res = await agent.post('/api/auth/refresh').expect(200);

    expect(cookieFrom(res, 'accessToken')).not.toBe('');
    expect(cookieFrom(res, 'refreshToken')).not.toBe('');
    await agent.get('/api/auth/me').expect(200);
  });

  it('returns 401 without a refresh cookie', async () => {
    await request(app).post('/api/auth/refresh').expect(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('deletes the session, so the old cookie stops working', async () => {
    await registerActive();
    const login = await request(app).post('/api/auth/login').send(credentials).expect(200);
    const cookie = cookieFrom(login, 'accessToken');

    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(200);

    expect(await prisma.session.count()).toBe(0);
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('clears both cookies', async () => {
    const agent = await loggedIn();

    const res = await agent.post('/api/auth/logout').expect(200);

    const cookies = String(res.headers['set-cookie']);
    expect(cookies).toMatch(/accessToken=;/);
    expect(cookies).toMatch(/refreshToken=;/);
  });

  it('succeeds even when not logged in', async () => {
    await request(app).post('/api/auth/logout').expect(200);
  });
});

describe('unknown routes', () => {
  it('returns 404 in the envelope', async () => {
    const res = await request(app).get('/api/nope').expect(404);

    expect(res.body).toMatchObject({ status: 'error', data: null });
  });
});
