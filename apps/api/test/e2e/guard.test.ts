import { describe, expect, it } from 'vitest';

import { assertTestCache, assertTestDatabase, assertTestLimiter } from './guard.js';

const TEST_URL = 'postgresql://booking:booking@localhost:5441/event_booking_test';

describe('assertTestDatabase: the end-to-end seed only ever touches the test database', () => {
  it.each([
    ['localhost', TEST_URL],
    ['127.0.0.1', 'postgresql://booking:booking@127.0.0.1:5441/event_booking_test'],
    ['the postgres:// spelling', 'postgres://booking:booking@localhost:5441/event_booking_test'],
    ['query parameters', `${TEST_URL}?schema=public`],
  ])('accepts the test database (%s)', (_name, url) => {
    expect(() => assertTestDatabase(url)).not.toThrow();
  });

  it.each([
    ['the dev database', 'postgresql://booking:booking@localhost:5440/event_booking'],
    [
      'the right port but another database',
      'postgresql://booking:booking@localhost:5441/event_booking',
    ],
    [
      'the test database name on the dev port',
      'postgresql://booking:booking@localhost:5440/event_booking_test',
    ],
    ['a similar name', 'postgresql://booking:booking@localhost:5441/event_booking_test2'],
    [
      'a remote host with the right port and name',
      'postgresql://u:p@db.example.com:5441/event_booking_test',
    ],
    ['a production-looking database', 'postgresql://u:p@prod-db.internal:5432/event_booking_prod'],
    [
      'a hosted database',
      'postgresql://u:p@ep-quiet-sun.eu-central-1.aws.neon.tech/neondb?sslmode=require',
    ],
    ['something that is not a URL', 'banana'],
    ['an empty string', ''],
    ['nothing at all', undefined],
  ])('refuses %s', (_name, url) => {
    expect(() => assertTestDatabase(url)).toThrow(/test database/i);
  });

  it('never puts the password in the error message', () => {
    const url = 'postgresql://booking:hunter2-secret@prod-db.internal:5432/event_booking';

    expect(() => assertTestDatabase(url)).toThrow(/test database/i);
    try {
      assertTestDatabase(url);
    } catch (error) {
      expect(String(error)).not.toContain('hunter2-secret');
    }
  });
});

// The seed empties the e2e API's cache: only ever the test Redis, database 2.
describe('assertTestCache: the end-to-end seed only ever empties the test cache', () => {
  it.each([
    ['localhost', 'redis://localhost:6391/2'],
    ['127.0.0.1', 'redis://127.0.0.1:6391/2'],
  ])('accepts the test cache (%s)', (_name, url) => {
    expect(() => assertTestCache(url)).not.toThrow();
  });

  it.each([
    ['the dev cache', 'redis://localhost:6392'],
    ['the dev limiter and queues', 'redis://localhost:6390'],
    ['the API tests (database 0)', 'redis://localhost:6391'],
    ['the API tests, written out', 'redis://localhost:6391/0'],
    ['the e2e rate limiter (database 1)', 'redis://localhost:6391/1'],
    ['a remote host with the right port and database', 'redis://cache.example.com:6391/2'],
    ['a hosted Redis', 'rediss://default:secret@eu1-quiet-sun.upstash.io:6379'],
    ['something that is not a URL', 'banana'],
    ['an empty string', ''],
  ])('refuses %s', (_name, url) => {
    expect(() => assertTestCache(url)).toThrow(/test cache/i);
  });

  it('never puts the password in the error message', () => {
    try {
      assertTestCache('rediss://default:hunter2-secret@eu1-quiet-sun.upstash.io:6379');
    } catch (error) {
      expect(String(error)).not.toContain('hunter2-secret');
    }
    expect.assertions(1);
  });
});

describe('assertTestLimiter: the end-to-end seed only ever empties the test rate limiter', () => {
  it.each([
    ['localhost', 'redis://localhost:6391/1'],
    ['127.0.0.1', 'redis://127.0.0.1:6391/1'],
  ])('accepts the e2e rate limiter (%s)', (_name, url) => {
    expect(() => assertTestLimiter(url)).not.toThrow();
  });

  it.each([
    ['the dev limiter and queues', 'redis://localhost:6390'],
    ['the dev limiter, database 1', 'redis://localhost:6390/1'],
    ['the dev cache', 'redis://localhost:6392'],
    ['the API tests (database 0)', 'redis://localhost:6391'],
    ['the e2e cache (database 2)', 'redis://localhost:6391/2'],
    ['a remote host with the right port and database', 'redis://cache.example.com:6391/1'],
    ['a hosted Redis', 'rediss://default:secret@eu1-quiet-sun.upstash.io:6379/1'],
    ['something that is not a URL', 'banana'],
    ['an empty string', ''],
  ])('refuses %s', (_name, url) => {
    expect(() => assertTestLimiter(url)).toThrow(/test rate limiter/i);
  });
});
