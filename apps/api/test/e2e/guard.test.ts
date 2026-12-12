import { describe, expect, it } from 'vitest';

import { assertTestDatabase } from './guard.js';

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
