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

const ELEVEN_MINUTES_MS = 11 * 60 * 1000;

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

describe('activation link', () => {
  beforeEach(async () => {
    await auth.register(input);
  });

  it('is emailed when a user registers', () => {
    expect(fakes.outbox).toHaveLength(1);
    expect(fakes.outbox[0]).toMatchObject({ to: input.email, subject: 'Activate your account' });
    expect(fakes.outbox[0]?.text).toContain('/auth/verify/');
  });

  it('blocks login until it is clicked, and sends a new one', async () => {
    await expect(auth.login(credentials)).rejects.toMatchObject({
      statusCode: 403,
      errorCode: 'EMAIL_NOT_VERIFIED',
    });
    expect(fakes.outbox).toHaveLength(2);
    expect(fakes.sessions.size).toBe(0);
  });

  it('activates the account and logs the user in', async () => {
    const result = await auth.verifyEmail(fakes.lastToken());

    expect(result.user.email).toBe(input.email);
    expect(fakes.users[0]?.verified).toBe(true);
    await expect(auth.login(credentials)).resolves.toHaveProperty('accessToken');
  });

  it('works only once', async () => {
    const token = fakes.lastToken();
    await auth.verifyEmail(token);

    await expect(auth.verifyEmail(token)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('expires after 10 minutes', async () => {
    fakes.advanceTime(ELEVEN_MINUTES_MS);

    await expect(auth.verifyEmail(fakes.lastToken())).rejects.toMatchObject({ statusCode: 400 });
  });

  it('stops working when a newer one is sent', async () => {
    const old = fakes.lastToken();
    await auth.resendActivation(input.email);

    await expect(auth.verifyEmail(old)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('gives the same reply to resend for an unknown email, and sends nothing', async () => {
    const known = await auth.resendActivation(input.email);
    const unknown = await auth.resendActivation('who@example.com');

    expect(unknown).toEqual(known);
    expect(fakes.outbox).toHaveLength(2);
  });
});

describe('forgot and reset password', () => {
  beforeEach(async () => {
    await auth.register(input);
    fakes.activate();
  });

  it('emails a reset link', async () => {
    await auth.forgotPassword(input.email);

    expect(fakes.outbox.at(-1)).toMatchObject({ subject: 'Reset your password' });
    expect(fakes.outbox.at(-1)?.text).toContain('/password/reset/');
  });

  it('gives the same reply for an unknown email, and sends nothing', async () => {
    const unknown = await auth.forgotPassword('who@example.com');
    expect(fakes.outbox).toHaveLength(1);

    await expect(auth.forgotPassword(input.email)).resolves.toEqual(unknown);
  });

  it('changes the password and logs out every device', async () => {
    await auth.login(credentials);
    await auth.forgotPassword(input.email);

    await auth.resetPassword(fakes.lastToken(), 'new-secret-123');

    expect(fakes.sessions.size).toBe(0);
    await expect(auth.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      auth.login({ ...credentials, password: 'new-secret-123' }),
    ).resolves.toHaveProperty('accessToken');
  });

  it('rejects a link that was already used', async () => {
    await auth.forgotPassword(input.email);
    const token = fakes.lastToken();
    await auth.resetPassword(token, 'new-secret-123');

    await expect(auth.resetPassword(token, 'another-123')).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('does not accept an activation link as a reset link', async () => {
    await auth.resendActivation(input.email);
    fakes.users[0]!.verified = false;
    await auth.resendActivation(input.email);

    await expect(auth.resetPassword(fakes.lastToken(), 'new-secret-123')).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe('Google sign-in', () => {
  beforeEach(() => {
    fakes.googleTokens.set('good', { googleId: 'g-1', email: input.email, name: input.name });
  });

  it('creates an activated account the first time', async () => {
    const result = await auth.loginWithGoogle('good');

    expect(result.user.email).toBe(input.email);
    expect(fakes.users[0]).toMatchObject({ verified: true, passwordHash: null });
    expect(fakes.outbox).toHaveLength(0);
  });

  it('uses the same account next time', async () => {
    await auth.loginWithGoogle('good');
    await auth.loginWithGoogle('good');

    expect(fakes.users).toHaveLength(1);
  });

  it('keeps the password of an activated account', async () => {
    await auth.register(input);
    fakes.activate();

    await auth.loginWithGoogle('good');

    expect(fakes.users).toHaveLength(1);
    await expect(auth.login(credentials)).resolves.toHaveProperty('accessToken');
  });

  it('removes the password of an account that was never activated', async () => {
    await auth.register(input);

    await auth.loginWithGoogle('good');

    await expect(auth.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token Google does not trust', async () => {
    await expect(auth.loginWithGoogle('bad')).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.users).toHaveLength(0);
  });
});
