import { describe, expect, it } from 'vitest';

import { defaultPolicies } from '../../../src/utils/rateLimiter/policies.js';

const MIN = 60_000;
const HOUR = 60 * MIN;

// The table in backend/rate-limiting §2. Every limit lives in policies.ts and nowhere else.
describe('defaultPolicies', () => {
  it('match the plan', () => {
    expect(defaultPolicies).toEqual({
      api: { name: 'api', limit: 300, windowMs: MIN },
      login: { name: 'login', limit: 5, windowMs: 15 * MIN },
      'login-ip': { name: 'login-ip', limit: 30, windowMs: 15 * MIN },
      register: { name: 'register', limit: 5, windowMs: HOUR },
      'email-send': { name: 'email-send', limit: 3, windowMs: HOUR },
      'email-send-ip': { name: 'email-send-ip', limit: 10, windowMs: HOUR },
      token: { name: 'token', limit: 10, windowMs: 15 * MIN },
      google: { name: 'google', limit: 20, windowMs: 15 * MIN },
      refresh: { name: 'refresh', limit: 60, windowMs: MIN },
      booking: { name: 'booking', limit: 20, windowMs: MIN },
      'admin-write': { name: 'admin-write', limit: 60, windowMs: MIN },
      'password-change': { name: 'password-change', limit: 5, windowMs: 15 * MIN },
    });
  });
});
