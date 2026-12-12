import axios from 'axios';
import { HttpResponse, http as rest } from 'msw';
import { describe, expect, it } from 'vitest';

import { failReply } from '@/test/envelope';
import { server } from '@/test/server';

import { errorMessage, toApiError } from './apiError';

const GENERAL = 'Something went wrong. Please try again.';
const OFFLINE = "Can't reach the server. Check your connection.";

// Makes a real Axios error from a fake reply.
const errorFrom = async (reply: () => Response) => {
  server.use(rest.get('/api/thing', reply));
  return axios.get('/api/thing').catch((error: unknown) => error);
};

describe('toApiError', () => {
  it('reads the status, code and message from the envelope', async () => {
    const error = await errorFrom(() =>
      failReply(403, { message: 'Please activate your account', code: 'EMAIL_NOT_VERIFIED' }),
    );

    expect(toApiError(error)).toEqual({
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Please activate your account',
      fieldErrors: {},
    });
  });

  it('collects field errors by field name', async () => {
    const error = await errorFrom(() =>
      failReply(
        400,
        { message: 'Invalid email address', field: 'email' },
        { message: 'Too small: expected string to have >=8 characters', field: 'password' },
      ),
    );

    expect(toApiError(error)).toMatchObject({
      status: 400,
      message: 'Invalid email address',
      fieldErrors: {
        email: 'Invalid email address',
        password: 'Too small: expected string to have >=8 characters',
      },
    });
  });

  it('keeps the first message when one field has two errors', async () => {
    const error = await errorFrom(() =>
      failReply(400, { message: 'First', field: 'code' }, { message: 'Second', field: 'code' }),
    );

    expect(toApiError(error).fieldErrors).toEqual({ code: 'First' });
  });

  it('uses a general message for server errors, whatever they say', async () => {
    const error = await errorFrom(() => failReply(500, { message: 'Internal details' }));

    expect(toApiError(error)).toMatchObject({ status: 500, message: GENERAL });
  });

  it('uses a general message when the reply is not our envelope', async () => {
    const error = await errorFrom(
      () => new HttpResponse('<html>Bad gateway</html>', { status: 502 }),
    );

    expect(toApiError(error)).toMatchObject({ status: 502, message: GENERAL, fieldErrors: {} });
  });

  it('says the server cannot be reached when there is no reply', async () => {
    const error = await errorFrom(() => HttpResponse.error());

    expect(toApiError(error)).toEqual({ status: null, message: OFFLINE, fieldErrors: {} });
  });

  it('uses a general message for anything that is not a request error', () => {
    expect(toApiError(new Error('Something broke'))).toEqual({
      status: null,
      message: GENERAL,
      fieldErrors: {},
    });
  });
});

describe('errorMessage', () => {
  it('gives the text to show the user', async () => {
    const error = await errorFrom(() => failReply(409, { message: 'Not enough seats left' }));

    expect(errorMessage(error)).toBe('Not enough seats left');
  });
});

describe('toApiError: limits (429)', () => {
  it("keeps the API's message and the RATE_LIMITED code", async () => {
    const error = await errorFrom(() =>
      failReply(429, {
        message: 'Too many attempts. Try again in 12 minutes.',
        code: 'RATE_LIMITED',
      }),
    );

    expect(toApiError(error)).toEqual({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many attempts. Try again in 12 minutes.',
      fieldErrors: {},
    });
  });

  // The hosts in front of the API (Vercel, Render) can answer 429 themselves,
  // with no envelope. That must not read "Something went wrong".
  it('says to wait when a 429 comes without our envelope', async () => {
    const error = await errorFrom(() => new HttpResponse('Too Many Requests', { status: 429 }));

    expect(toApiError(error)).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment and try again.',
    });
  });
});
