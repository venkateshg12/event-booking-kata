import { beforeEach, describe, expect, it } from 'vitest';

import { VerificationLinkType } from '../../../src/constants/verificationLinkType.js';
import { PermanentJobError } from '../../../src/jobs/errors.js';
import { parsePayload } from '../../../src/jobs/payloads.js';
import {
  processAuthActivation,
  processAuthReset,
} from '../../../src/jobs/processors/authEmails.js';
import { queueFor } from '../../../src/jobs/queues.js';
import type { UserRecord } from '../../../src/repositories/user.repository.js';
import { hashToken } from '../../../src/utils/auth/token.js';
import { MailerError, type Mail } from '../../../src/utils/email/mailer.js';

// backend/background-jobs §3 (J5): the worker makes the link. The job holds only the
// user's id, so no token ever reaches Redis or the dashboard.
const now = new Date('2027-03-01T10:00:00.000Z');
const TEN_MINUTES_MS = 10 * 60 * 1000;

const user = (changes: Partial<UserRecord> = {}): UserRecord => ({
  id: 'u1',
  name: 'Asha Rao',
  email: 'asha@example.com',
  role: 'USER',
  passwordHash: 'hash',
  googleId: null,
  verified: false,
  createdAt: now,
  ...changes,
});

let users: Map<string, UserRecord>;
let links: { userId: string; type: VerificationLinkType; tokenHash: string; expiresAt: Date }[];
let sent: Mail[];
let recorded: Set<string>;
let mailerError: Error | undefined;

const deps = {
  users: { findById: async (id: string) => users.get(id) ?? null },
  links: {
    replace: async (
      userId: string,
      type: VerificationLinkType,
      tokenHash: string,
      expiresAt: Date,
    ) => void links.push({ userId, type, tokenHash, expiresAt }),
  },
  sentEmails: {
    has: async (key: string) => recorded.has(key),
    record: async (key: string) => void recorded.add(key),
  },
  mailer: {
    send: async (mail: Mail) => {
      if (mailerError) throw mailerError;
      sent.push(mail);
    },
  },
  now: () => now,
};

const activation = processAuthActivation(deps);
const reset = processAuthReset(deps);
const tokenIn = (mail: Mail) => mail.text.match(/[a-f0-9]{64}/)![0];

beforeEach(() => {
  users = new Map([['u1', user()]]);
  links = [];
  sent = [];
  recorded = new Set();
  mailerError = undefined;
});

describe('auth email jobs', () => {
  it('go on the email queue, which is rate limited for Gmail', () => {
    expect(queueFor('auth.activation')).toBe('email');
    expect(queueFor('auth.reset')).toBe('email');
  });

  it('carry the user id only', () => {
    expect(parsePayload('auth.activation', { userId: 'u1', token: 'abc' })).toEqual({
      userId: 'u1',
    });
    expect(parsePayload('auth.reset', { userId: 'u1' })).toEqual({ userId: 'u1' });
  });
});

describe('auth.activation', () => {
  it('saves a new link for 10 minutes and emails it to the user', async () => {
    await activation({ userId: 'u1' }, { id: 'job-1' });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'asha@example.com', subject: 'Activate your account' });
    expect(sent[0]!.text).toContain('/auth/verify/');
    expect(links).toEqual([
      {
        userId: 'u1',
        type: VerificationLinkType.EmailVerification,
        tokenHash: hashToken(tokenIn(sent[0]!)),
        expiresAt: new Date(now.getTime() + TEN_MINUTES_MS),
      },
    ]);
    expect(recorded.has('job-1')).toBe(true);
  });

  it('welcomes the new user to Seatwise by name', async () => {
    await activation({ userId: 'u1' }, { id: 'job-1' });

    expect(sent[0]!.text).toContain('Welcome to Seatwise!');
    expect(sent[0]!.html).toContain('Welcome to Seatwise!');
  });

  it('sends nothing when the account is already active', async () => {
    users.set('u1', user({ verified: true }));

    await activation({ userId: 'u1' }, { id: 'job-1' });

    expect(sent).toEqual([]);
    expect(links).toEqual([]);
  });

  it('sends nothing when the user no longer exists', async () => {
    await activation({ userId: 'gone' }, { id: 'job-1' });

    expect(sent).toEqual([]);
    expect(links).toEqual([]);
  });
});

describe('auth.reset', () => {
  it('saves a new reset link for 10 minutes and emails it', async () => {
    users.set('u1', user({ verified: true }));

    await reset({ userId: 'u1' }, { id: 'job-2' });

    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('/password/reset/');
    expect(links).toEqual([
      expect.objectContaining({
        type: VerificationLinkType.PasswordReset,
        tokenHash: hashToken(tokenIn(sent[0]!)),
      }),
    ]);
  });

  it('sends nothing when the user no longer exists', async () => {
    await reset({ userId: 'gone' }, { id: 'job-2' });

    expect(sent).toEqual([]);
  });
});

describe('auth email delivery', () => {
  it('sends nothing for a job id it has already sent', async () => {
    recorded.add('job-1');

    await activation({ userId: 'u1' }, { id: 'job-1' });

    expect(sent).toEqual([]);
    expect(links).toEqual([]);
  });

  it('fails for good on a malformed payload', async () => {
    await expect(activation({ id: 'u1' }, { id: 'job-1' })).rejects.toBeInstanceOf(
      PermanentJobError,
    );
  });

  it('fails for good when Gmail refuses the address', async () => {
    mailerError = new MailerError('Bad request', 400);

    await expect(activation({ userId: 'u1' }, { id: 'job-1' })).rejects.toBeInstanceOf(
      PermanentJobError,
    );
  });

  it('passes a temporary Gmail failure back, so BullMQ tries again', async () => {
    mailerError = new MailerError('Unavailable', 503);

    await expect(activation({ userId: 'u1' }, { id: 'job-1' })).rejects.toBe(mailerError);
    expect(recorded.has('job-1')).toBe(false);
  });
});
