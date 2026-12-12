import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';

const app = createApp();

// Problem 12: the API sent `X-Powered-By: Express` and no security headers.
// It only serves JSON, so it tells browsers to run nothing from it, never
// frame it, and never guess a different content type. Every reply has them,
// errors included.
const expected = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

describe('security headers', () => {
  it.each([
    ['a success', () => request(app).get('/api/health'), 200],
    ['a 404', () => request(app).get('/api/nothing-here'), 404],
    [
      'a 400 for JSON it cannot read',
      () => request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{'),
      400,
    ],
    [
      'a 413 for a body over the limit',
      () =>
        request(app)
          .post('/api/auth/login')
          .set('Content-Type', 'application/json')
          .send(JSON.stringify({ password: 'x'.repeat(200_000) })),
      413,
    ],
  ])('are on %s', async (_case, send, status) => {
    const res = await send().expect(status);

    expect(res.headers).toMatchObject(expected);
  });

  it('does not say which server software runs the API', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
