import { defineConfig } from 'vitest/config';

// Tests always run against the separate test database (port 5441),
// never the dev one. The app only ever reads DATABASE_URL, so tests
// point it at the test database here.
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://booking:booking@localhost:5441/event_booking_test';
// Tests that need Redis use this one (in memory). The app itself gets no
// REDIS_URL, so every other test counts limits in memory, per app.
const testRedisUrl = process.env.TEST_REDIS_URL ?? 'redis://localhost:6391';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // `pnpm coverage`: every source file counts, tested or not. The Prisma
    // client is generated, so it is left out.
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/**/*.test.ts'],
      reporter: ['text', 'text-summary'],
    },
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      TEST_REDIS_URL: testRedisUrl,
      REDIS_URL: '',
      REDIS_CACHE_URL: '',
      // Secrets for tests only; real ones come from .env.
      JWT_SECRET: 'test-access-secret-only-for-tests',
      JWT_REFRESH_SECRET: 'test-refresh-secret-only-for-tests',
    },
    // API tests share one database, so run test files one at a time.
    fileParallelism: false,
  },
});
