import { defineConfig } from 'vitest/config';

// Tests always run against the separate test database (port 5441),
// never the dev one. The app only ever reads DATABASE_URL, so tests
// point it at the test database here.
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://booking:booking@localhost:5441/event_booking_test';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      // Secrets for tests only; real ones come from .env.
      JWT_SECRET: 'test-access-secret-only-for-tests',
      JWT_REFRESH_SECRET: 'test-refresh-secret-only-for-tests',
    },
    // API tests share one database, so run test files one at a time.
    fileParallelism: false,
  },
});
