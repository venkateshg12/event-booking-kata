import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import { seedAdmin } from '../../src/seed/seedAdmin.js';

const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const admin = { name: 'Admin', email: 'admin@example.com', password: 'admin-secret-123' };
const login = (password: string) =>
  request(app).post('/api/auth/login').send({ email: admin.email, password });

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seedAdmin', () => {
  it('creates a verified admin', async () => {
    await seedAdmin(admin);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: admin.email } });
    expect(user).toMatchObject({ role: 'ADMIN', verified: true });
    expect(user.passwordHash).not.toBe(admin.password);
  });

  it('creates an admin who can log in straight away', async () => {
    await seedAdmin(admin);

    const res = await login(admin.password).expect(200);

    expect(res.body.data.role).toBe('ADMIN');
  });

  it('can be run again without making a second admin', async () => {
    await seedAdmin(admin);
    await seedAdmin(admin);

    expect(await prisma.user.count()).toBe(1);
  });

  it('takes over an account someone else registered with that email', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...admin, password: 'squatter-pass', confirmPassword: 'squatter-pass' })
      .expect(201);

    await seedAdmin(admin);

    await login('squatter-pass').expect(401);
    await login(admin.password).expect(200);
  });
});
