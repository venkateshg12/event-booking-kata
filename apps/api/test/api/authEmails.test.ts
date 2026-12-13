import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import type { JobQueue } from '../../src/jobs/jobQueue.js';
import type { Mail } from '../../src/utils/email/mailer.js';

// backend/background-jobs §3 (J5): the request only adds a job. The worker makes the
// link later, so the request itself saves no link and sends no email.
const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

const added: { name: string; payload: unknown }[] = [];
const sent: Mail[] = [];
let addError: Error | undefined;

const jobQueue: JobQueue = {
  async add(name, payload) {
    if (addError) throw addError;
    added.push({ name, payload });
  },
};

const app = createApp({
  ...createDeps(),
  mailer: { send: async (mail) => void sent.push(mail) },
  jobs: { jobQueue },
});

const post = (path: string, body: object) => request(app).post(`/api/auth${path}`).send(body);

beforeEach(async () => {
  added.length = 0;
  sent.length = 0;
  addError = undefined;
  await prisma.user.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('auth emails through the job queue', () => {
  it('register adds an activation job for the new user, and saves no link itself', async () => {
    const response = await post('/register', account).expect(201);

    expect(added).toEqual([
      { name: 'auth.activation', payload: { userId: response.body.data.id } },
    ]);
    expect(await prisma.verificationLink.count()).toBe(0);
    expect(sent).toEqual([]);
  });

  it('forgot password adds a reset job, with the usual reply', async () => {
    const { body } = await post('/register', account).expect(201);
    added.length = 0;

    const response = await post('/password/forgot', { email: account.email }).expect(200);

    expect(response.body.data.message).toBe(
      'If an account with that email exists, we have sent a reset link.',
    );
    expect(added).toEqual([{ name: 'auth.reset', payload: { userId: body.data.id } }]);
  });

  it('register still answers 201 with the user when the job cannot be added', async () => {
    addError = new Error('Redis is down');
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await post('/register', account).expect(201);

    expect(response.body.data).toMatchObject({ name: account.name, email: account.email });
  });
});
