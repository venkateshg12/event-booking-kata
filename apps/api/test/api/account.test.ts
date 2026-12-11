import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import type { Mail } from '../../src/utils/email/mailer.js';

const outbox: Mail[] = [];
const app = createApp({
  ...createDeps(),
  mailer: {
    send: async (mail) => {
      outbox.push(mail);
    },
  },
  google: {
    verify: async (credential) =>
      credential === 'good'
        ? { googleId: 'g-1', email: 'ravi@example.com', name: 'Ravi Kumar' }
        : null,
  },
});

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: account.email, password: account.password };

const post = (path: string, body: object = {}) => request(app).post(`/api/auth${path}`).send(body);

// The token inside the link of the newest email.
const lastToken = () => outbox.at(-1)!.text.match(/[a-f0-9]{64}/)![0];

beforeEach(async () => {
  outbox.length = 0;
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('account activation', () => {
  it('blocks login until the emailed link is clicked', async () => {
    await post('/register', account).expect(201);

    const blocked = await post('/login', credentials).expect(403);
    expect(blocked.body.errors[0].code).toBe('EMAIL_NOT_VERIFIED');

    const verified = await post(`/verify/${lastToken()}`).expect(200);
    expect(String(verified.headers['set-cookie'])).toMatch(/accessToken=/);

    await post('/login', credentials).expect(200);
  });

  it('returns 400 for a made-up link', async () => {
    await post('/verify/made-up').expect(400);
  });

  it('sends a new link on request', async () => {
    await post('/register', account).expect(201);

    await post('/verify/resend', { email: account.email }).expect(200);

    expect(outbox).toHaveLength(2);
  });
});

describe('forgot and reset password', () => {
  it('replaces the password using the emailed link, once', async () => {
    await post('/register', account).expect(201);
    await post('/password/forgot', { email: account.email }).expect(200);
    const token = lastToken();

    await post(`/password/reset/${token}`, { password: 'new-secret-123' }).expect(200);

    await post('/login', credentials).expect(401);
    await post('/login', { ...credentials, password: 'new-secret-123' }).expect(200);
    await post(`/password/reset/${token}`, { password: 'again-123456' }).expect(400);
  });

  it('answers 200 for an unknown email without sending anything', async () => {
    await post('/password/forgot', { email: 'who@example.com' }).expect(200);

    expect(outbox).toHaveLength(0);
  });

  it('returns 400 for a password that is too short', async () => {
    await post('/password/reset/anything', { password: 'short' }).expect(400);
  });
});

describe('POST /api/auth/google', () => {
  it('signs up and logs in', async () => {
    const res = await post('/google', { credential: 'good' }).expect(200);

    expect(res.body.data.email).toBe('ravi@example.com');
    expect(String(res.headers['set-cookie'])).toMatch(/refreshToken=/);
  });

  it('returns 401 for a bad Google token', async () => {
    await post('/google', { credential: 'bad' }).expect(401);
  });
});
