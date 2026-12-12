import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { errorHandler } from '../../../src/middleware/errorHandler.js';
import { createRateLimit, retryMessage } from '../../../src/middleware/rateLimit.js';
import { createMemoryStore } from '../../../src/utils/rateLimiter/memoryStore.js';
import type { Policy } from '../../../src/utils/rateLimiter/types.js';

const three: Policy = { name: 'three', limit: 3, windowMs: 15 * 60_000 };

// A tiny app: POST /try is limited by `policies`, keyed by body.key when
// there is one, otherwise by the client's IP.
const appWith = (...policies: Policy[]) => {
  const app = express();
  app.use(express.json());
  const rateLimit = createRateLimit(createMemoryStore());
  let handled = 0;
  app.post(
    '/try',
    ...policies.map((policy) => rateLimit(policy, (req) => req.body?.key)),
    (_req, res) => {
      handled += 1;
      res.json({ status: 'success', data: null });
    },
  );
  app.use(errorHandler);
  return { app, handled: () => handled };
};

describe('rateLimit middleware', () => {
  it('sets RateLimit-Limit, -Remaining and -Reset on an allowed reply', async () => {
    const { app } = appWith(three);

    const res = await request(app).post('/try').send({ key: 'asha' }).expect(200);

    expect(res.headers['ratelimit-limit']).toBe('3');
    expect(res.headers['ratelimit-remaining']).toBe('2');
    const reset = Number(res.headers['ratelimit-reset']);
    expect(Number.isInteger(reset)).toBe(true);
    expect(reset).toBeGreaterThan(0);
    expect(reset).toBeLessThanOrEqual(15 * 60);
  });

  it('answers 429 with Retry-After and the envelope once the limit is reached, and skips the route', async () => {
    const { app, handled } = appWith(three);
    for (let n = 0; n < 3; n++) await request(app).post('/try').send({ key: 'asha' }).expect(200);

    const res = await request(app).post('/try').send({ key: 'asha' }).expect(429);

    expect(res.body).toEqual({
      status: 'error',
      data: null,
      errors: [
        {
          message: expect.stringMatching(/^Too many attempts\. Try again in /),
          code: 'RATE_LIMITED',
        },
      ],
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(res.headers['ratelimit-reset']).toBe(res.headers['retry-after']);
    expect(res.headers['ratelimit-remaining']).toBe('0');
    expect(res.body.errors[0].message).toBe(retryMessage(retryAfter));
    expect(handled()).toBe(3);
  });

  it('keys by the IP when the key function finds nothing', async () => {
    const { app } = appWith({ ...three, limit: 1 });

    await request(app).post('/try').send({}).expect(200);
    await request(app).post('/try').send({}).expect(429);
    await request(app).post('/try').send({ key: 'asha' }).expect(200);
  });

  it.each([
    [
      'the strict one first',
      [
        { ...three, name: 'strict', limit: 2 },
        { ...three, name: 'loose', limit: 10 },
      ],
    ],
    [
      'the strict one last',
      [
        { ...three, name: 'loose', limit: 10 },
        { ...three, name: 'strict', limit: 2 },
      ],
    ],
  ])(
    'with two limits, the headers show the one closest to its end (%s)',
    async (_case, policies) => {
      const { app } = appWith(...policies);

      const res = await request(app).post('/try').send({ key: 'asha' }).expect(200);

      expect(res.headers['ratelimit-limit']).toBe('2');
      expect(res.headers['ratelimit-remaining']).toBe('1');
    },
  );
});

describe('retryMessage', () => {
  it.each([
    [1, 'Too many attempts. Try again in 1 second.'],
    [30, 'Too many attempts. Try again in 30 seconds.'],
    [59, 'Too many attempts. Try again in 59 seconds.'],
    [60, 'Too many attempts. Try again in 1 minute.'],
    [61, 'Too many attempts. Try again in 2 minutes.'],
    [720, 'Too many attempts. Try again in 12 minutes.'],
  ])('%i seconds → "%s"', (seconds, message) => {
    expect(retryMessage(seconds)).toBe(message);
  });
});
