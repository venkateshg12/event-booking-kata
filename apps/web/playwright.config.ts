import { defineConfig, devices } from '@playwright/test';

import {
  API_URL,
  E2E_SECRETS,
  MAIL_DIR,
  TEST_CACHE_URL,
  TEST_DATABASE_URL,
  TEST_LIMITER_URL,
  WEB_URL,
} from './e2e/support/env';

// End-to-end tests (docs/frontend/build-plan.md §1): a real browser, the real API, the
// built web app, and the TEST database. Nothing here can reach the dev database.
export default defineConfig({
  testDir: './e2e',
  // One worker, one file at a time: the specs share the one test database.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: WEB_URL,
    locale: 'en-US',
    timezoneId: 'Asia/Kolkata', // dates read the same on every machine
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'API',
      // Starts the API on the test database, with emails written to files.
      command: 'pnpm --filter @event-booking/api e2e:server',
      url: `${API_URL}/api/health`,
      // Never reuse a server that is already there: it could be the dev one.
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: new URL(API_URL).port,
        DATABASE_URL: TEST_DATABASE_URL, // set here, not inherited from the shell
        ...E2E_SECRETS,
        CLIENT_URL: WEB_URL, // the links in emails point here
        E2E_MAIL_DIR: MAIL_DIR,
        NODE_ENV: 'test',
        // The test Redis, database 1, so the API tests (database 0) never
        // share counters with it.
        REDIS_URL: TEST_LIMITER_URL,
        // The cache is on, so the browser tests see seats live through it.
        // Set here, so it is never the dev cache from the shell.
        REDIS_CACHE_URL: TEST_CACHE_URL,
        TRUST_PROXY: '0',
        // No real Google or Gmail, whatever the shell has.
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        GMAIL_SENDER_REFRESH_TOKEN: '',
        GMAIL_SENDER_EMAIL: '',
      },
    },
    {
      name: 'Web',
      // The built app, served like production, with /api forwarded to the e2e API.
      command: 'pnpm build && pnpm preview --port 4173 --strictPort',
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { VITE_API_PROXY_TARGET: API_URL, VITE_GOOGLE_CLIENT_ID: '' },
    },
  ],
});
