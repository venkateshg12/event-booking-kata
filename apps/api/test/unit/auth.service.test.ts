import { beforeEach, describe, expect, it } from 'vitest';

import { createAuthService } from '../../src/services/auth.service.js';
import { createFakeDeps } from '../fakes/auth.fakes.js';

const input = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

describe('register', () => {
  it('creates a USER and does not return the password', async () => {
    const user = await auth.register(input);

    expect(user).toMatchObject({ name: input.name, email: input.email, role: 'USER' });
    expect(user).not.toHaveProperty('passwordHash');
    expect(user).not.toHaveProperty('password');
  });

  it('returns createdAt as an ISO string', async () => {
    const user = await auth.register(input);

    expect(new Date(user.createdAt).toISOString()).toBe(user.createdAt);
  });

  it('stores a hash, not the password', async () => {
    await auth.register(input);

    expect(fakes.users[0]?.passwordHash).toBe('hashed:secret123');
  });

  it('rejects an email that is already registered with 409', async () => {
    await auth.register(input);

    await expect(auth.register(input)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Email is already registered',
    });
  });
});
