import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { createDeps } from '../../src/config/deps.js';
import { READY_TIMEOUT_MS } from '../../src/utils/health/readiness.js';

// backend/background-jobs J7: /api/health says the process is up; /api/health/ready says
// what each dependency is doing. Only the database is required: the rate
// limiter, the cache and the queue all have a fallback.
const deps = createDeps();
const up = async () => {};
const down = async () => {
  throw new Error('connection refused');
};
const never = () => new Promise<never>(() => {});

const ready = (health: Partial<typeof deps.health> = {}) =>
  request(createApp({ ...deps, health: { ...deps.health, ...health } })).get('/api/health/ready');

describe('GET /api/health/ready', () => {
  it('without Redis: the database is up and the rest is off', async () => {
    const response = await ready();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      checks: { database: 'up', redis: 'off', cache: 'off', queue: 'off' },
    });
  });

  it('answers 200, degraded, when a dependency with a fallback is down', async () => {
    const response = await ready({ redis: down, cache: up });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'degraded',
      checks: { database: 'up', redis: 'down', cache: 'up', queue: 'off' },
    });
  });

  it('answers 503 when the database is down', async () => {
    const response = await ready({ database: down });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'down',
      checks: { database: 'down', redis: 'off', cache: 'off', queue: 'off' },
    });
  });

  it(`counts a check that takes longer than ${READY_TIMEOUT_MS} ms as down`, async () => {
    const started = Date.now();
    const response = await ready({ queue: never });

    expect(response.body.checks.queue).toBe('down');
    expect(Date.now() - started).toBeLessThan(READY_TIMEOUT_MS + 1_000);
  });

  it('is never cached', async () => {
    const response = await ready();

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('is not rate limited, like /api/health', async () => {
    const app = createApp({
      ...deps,
      rateLimits: {
        ...deps.rateLimits,
        policies: {
          ...deps.rateLimits.policies,
          api: { ...deps.rateLimits.policies.api, limit: 1 },
        },
      },
    });

    for (let i = 0; i < 3; i += 1) {
      await request(app).get('/api/health/ready').expect(200);
    }
  });
});
