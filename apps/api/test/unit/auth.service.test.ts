import { beforeEach, describe, expect, it } from 'vitest';

import { createAuthService } from '../../src/services/auth.service.js';
import { createFakeDeps } from '../fakes/auth.fakes.js';

const input = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: input.email, password: input.password };

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

// Registers and activates, so the user can log in.
const registerActive = async () => {
  await auth.register(input);
  fakes.activate();
};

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

describe('login', () => {
  beforeEach(async () => {
    await registerActive();
  });

  it('creates a session and returns the user and both tokens', async () => {
    const result = await auth.login(credentials);

    expect(result.user).toMatchObject({ email: input.email, role: 'USER' });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(fakes.sessions.size).toBe(1);
  });

  it('creates a separate session for every login', async () => {
    await auth.login(credentials);
    await auth.login(credentials);

    expect(fakes.sessions.size).toBe(2);
  });

  it.each([
    ['wrong password', { ...credentials, password: 'nope-nope' }],
    ['unknown email', { ...credentials, email: 'who@example.com' }],
  ])('gives the same error for a %s', async (_case, attempt) => {
    await expect(auth.login(attempt)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid email or password',
    });
    expect(fakes.sessions.size).toBe(0);
  });
});

// Problem 13: an unknown email used to return at once, while a known one
// waited for bcrypt, so the reply time told which emails have accounts. Every
// failed login must do the same work: one compare against a hash made by the
// same hasher (so with the same bcrypt cost).
describe('login takes as long for an unknown email as for a wrong password', () => {
  // Records every hash the service compares a password against.
  const watchCompares = () => {
    const compared: string[] = [];
    const watched = createAuthService({
      ...fakes.deps,
      hasher: {
        ...fakes.deps.hasher,
        compare: async (password, hash) => {
          compared.push(hash);
          return fakes.deps.hasher.compare(password, hash);
        },
      },
    });
    return { watched, compared };
  };

  it('compares the password once for a wrong password', async () => {
    await registerActive();
    const { watched, compared } = watchCompares();

    await expect(watched.login({ ...credentials, password: 'nope-nope' })).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(compared).toEqual(['hashed:secret123']);
  });

  it('compares the password once for an unknown email, against a hash from the same hasher', async () => {
    const { watched, compared } = watchCompares();

    await expect(watched.login({ ...credentials, email: 'who@example.com' })).rejects.toMatchObject(
      { statusCode: 401, message: 'Invalid email or password' },
    );

    expect(compared).toHaveLength(1);
    expect(compared[0]).toMatch(/^hashed:/); // made by hasher.hash, not a fixed string
  });

  it('compares once for an account made with Google, which has no password', async () => {
    fakes.googleTokens.set('good', { googleId: 'g-1', email: input.email, name: input.name });
    await auth.loginWithGoogle('good');
    const { watched, compared } = watchCompares();

    await expect(watched.login(credentials)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid email or password',
    });

    expect(compared).toHaveLength(1);
    expect(compared[0]).toMatch(/^hashed:/);
  });

  it('never lets the stand-in hash log anyone in', async () => {
    const { watched, compared } = watchCompares();
    await expect(watched.login({ ...credentials, email: 'who@example.com' })).rejects.toThrow();

    // Whatever the stand-in hash was made from, guessing it must not work.
    expect(compared).toHaveLength(1);
    const [standIn] = compared;
    const guess = standIn!.replace(/^hashed:/, '');
    await expect(
      watched.login({ email: 'who@example.com', password: guess }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.sessions.size).toBe(0);
  });
});

describe('getUser', () => {
  it('returns the public user', async () => {
    const registered = await auth.register(input);

    await expect(auth.getUser(registered.id)).resolves.toEqual(registered);
  });

  it('rejects a user that no longer exists with 401', async () => {
    await expect(auth.getUser('missing-id')).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('refresh', () => {
  beforeEach(async () => {
    await registerActive();
  });

  it('returns a new access token and a new refresh token', async () => {
    const { refreshToken } = await auth.login(credentials);

    const next = await auth.refresh(refreshToken);

    expect(next.accessToken).toBeTruthy();
    expect(next.refreshToken).not.toBe(refreshToken);
  });

  it('accepts the new refresh token next time', async () => {
    const { refreshToken } = await auth.login(credentials);
    const next = await auth.refresh(refreshToken);
    fakes.advanceTime(60_000);

    await expect(auth.refresh(next.refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('allows the previous token for a few seconds (two tabs at once)', async () => {
    const { refreshToken } = await auth.login(credentials);
    await auth.refresh(refreshToken);

    await expect(auth.refresh(refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('deletes the session when an old token is used again later', async () => {
    const { refreshToken } = await auth.login(credentials);
    await auth.refresh(refreshToken);
    fakes.advanceTime(11_000);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.sessions.size).toBe(0);
  });

  it('rejects a token that is not a valid refresh token', async () => {
    await expect(auth.refresh('not-a-token')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects an access token used as a refresh token', async () => {
    const { accessToken } = await auth.login(credentials);

    await expect(auth.refresh(accessToken)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects the token once its session has been deleted (logged out)', async () => {
    const { refreshToken } = await auth.login(credentials);
    const [sessionId] = fakes.sessions.keys();
    await auth.logout(sessionId!);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects the token once the session is older than 30 days', async () => {
    const { refreshToken } = await auth.login(credentials);
    fakes.advanceTime(THIRTY_DAYS_MS + 1_000);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('logout', () => {
  it('deletes only that session', async () => {
    await registerActive();
    await auth.login(credentials);
    await auth.login(credentials);
    const [first] = fakes.sessions.keys();

    await auth.logout(first!);

    expect(fakes.sessions.size).toBe(1);
    expect(fakes.sessions.has(first!)).toBe(false);
  });
});
