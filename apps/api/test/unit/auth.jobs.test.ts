import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JobQueue } from '../../src/jobs/jobQueue.js';
import { ACTIVATION_SENT, RESET_SENT, createAuthService } from '../../src/services/auth.service.js';
import { createFakeDeps } from '../fakes/auth.fakes.js';

// backend/background-jobs §3 (J5): register, login, resend and forgot-password add a job
// with the user's id; the worker makes the link and sends it. The replies
// don't change, even when the job can't be added.
const input = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

type Added = { name: string; payload: unknown; jobId: string };

let fakes: ReturnType<typeof createFakeDeps>;
let added: Added[];
let addError: Error | undefined;
let auth: ReturnType<typeof createAuthService>;

const jobQueue: JobQueue = {
  async add(name, payload, { jobId }) {
    if (addError) throw addError;
    added.push({ name, payload, jobId });
  },
};

beforeEach(() => {
  fakes = createFakeDeps();
  added = [];
  addError = undefined;
  auth = createAuthService({ ...fakes.deps, jobQueue });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const userId = () => fakes.users[0]!.id;

describe('auth emails go through the job queue', () => {
  it('register adds an activation job with the user id only, and sends nothing itself', async () => {
    await auth.register(input);

    expect(added).toEqual([
      { name: 'auth.activation', payload: { userId: userId() }, jobId: expect.any(String) },
    ]);
    expect(added[0]!.jobId).toMatch(new RegExp(`^auth-activation_${userId()}_[0-9a-f-]{36}$`));
    expect(fakes.outbox).toEqual([]);
  });

  it('logging in before activating adds a new activation job', async () => {
    await auth.register(input);
    added.length = 0;

    await expect(auth.login({ email: input.email, password: input.password })).rejects.toThrow(
      'Please activate your account',
    );

    expect(added).toEqual([expect.objectContaining({ name: 'auth.activation' })]);
  });

  it('resend adds a job with a new id each time', async () => {
    await auth.register(input);

    await auth.resendActivation(input.email);
    await auth.resendActivation(input.email);

    expect(added.map((job) => job.name)).toEqual([
      'auth.activation',
      'auth.activation',
      'auth.activation',
    ]);
    expect(new Set(added.map((job) => job.jobId)).size).toBe(3);
  });

  it('resend adds nothing for an active or unknown account, with the same reply', async () => {
    await auth.register(input);
    fakes.activate();
    added.length = 0;

    expect(await auth.resendActivation(input.email)).toEqual({ message: ACTIVATION_SENT });
    expect(await auth.resendActivation('nobody@example.com')).toEqual({
      message: ACTIVATION_SENT,
    });
    expect(added).toEqual([]);
  });

  it('forgot password adds a reset job for an account, and nothing for an unknown email', async () => {
    await auth.register(input);
    added.length = 0;

    expect(await auth.forgotPassword(input.email)).toEqual({ message: RESET_SENT });
    expect(await auth.forgotPassword('nobody@example.com')).toEqual({ message: RESET_SENT });

    expect(added).toEqual([
      {
        name: 'auth.reset',
        payload: { userId: userId() },
        jobId: expect.stringMatching(new RegExp(`^auth-reset_${userId()}_`)),
      },
    ]);
    expect(fakes.outbox).toEqual([]);
  });
});

describe('when the job cannot be added', () => {
  beforeEach(() => {
    addError = new Error('Redis is down');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('register still succeeds and logs the failure', async () => {
    const user = await auth.register(input);

    expect(user).toMatchObject({ email: input.email });
    expect(console.error).toHaveBeenCalled();
  });

  it('resend and forgot password give their usual reply', async () => {
    await auth.register(input);

    expect(await auth.resendActivation(input.email)).toEqual({ message: ACTIVATION_SENT });
    expect(await auth.forgotPassword(input.email)).toEqual({ message: RESET_SENT });
  });
});
