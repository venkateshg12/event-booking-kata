import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';

const app = createApp();

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

const register = (body: object = account) => request(app).post('/api/auth/register').send(body);

beforeEach(async () => {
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
});

describe('unknown routes', () => {
  it('returns 404 in the envelope', async () => {
    const res = await request(app).get('/api/nope').expect(404);

    expect(res.body).toMatchObject({ status: 'error', data: null });
  });
});
