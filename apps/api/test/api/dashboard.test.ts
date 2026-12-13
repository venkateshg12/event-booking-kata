import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// backend/background-jobs §7 (J7): the job dashboard is for admins only. These tests run
// without Redis, where there are no queues to show.
const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const loggedInAs = async (role: 'USER' | 'ADMIN') => {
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

beforeEach(async () => {
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('/api/admin/queues', () => {
  it('answers 401 to a guest', async () => {
    await request(app).get('/api/admin/queues').expect(401);
    await request(app).get('/api/admin/queues/api/queues').expect(401);
  });

  it('answers 403 to a user', async () => {
    const user = await loggedInAs('USER');

    await user.get('/api/admin/queues').expect(403);
    await user.get('/api/admin/queues/api/queues').expect(403);
  });

  it('tells an admin that the dashboard needs Redis', async () => {
    const admin = await loggedInAs('ADMIN');

    const response = await admin.get('/api/admin/queues').expect(503);

    expect(response.body.errors[0].message).toBe('The job dashboard needs Redis');
  });
});
