import { join } from 'node:path';

// Shared by playwright.config.ts and the specs. Everything the browser tests
// touch lives on these ports: never the dev API (4000) or the dev web app
// (5173), and never the dev database (5440).
export const API_URL = 'http://localhost:4100';
export const WEB_URL = 'http://localhost:4173';

// The test database, the same one the API tests use (docker-compose db-test).
// The seed refuses any other (apps/api/test/e2e/guard.ts), so a stray
// DATABASE_URL in the shell can never be used by mistake.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://booking:booking@localhost:5441/event_booking_test';

// The cache of the e2e API: the test Redis, database 2 (the API tests use 0,
// the e2e rate limiter 1). The seed clears it, and refuses any other Redis.
export const TEST_CACHE_URL = 'redis://localhost:6391/2';

// The e2e API's rate limit counts and job queues. The seed clears it too.
export const TEST_LIMITER_URL = 'redis://localhost:6391/1';

// The e2e API writes the emails it would send into this folder (git-ignored).
export const MAIL_DIR = join(import.meta.dirname, '..', '..', '.e2e-mail');

// Secrets for the e2e API and seed only. Real ones come from .env and are never used here.
export const E2E_SECRETS = {
  JWT_SECRET: 'e2e-access-secret-only-for-tests',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-only-for-tests',
};
