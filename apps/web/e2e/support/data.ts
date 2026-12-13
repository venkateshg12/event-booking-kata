import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

import { E2E_SECRETS, MAIL_DIR, TEST_CACHE_URL, TEST_DATABASE_URL, TEST_LIMITER_URL } from './env';

// Puts the test database back to the seed data, empties the e2e API's cache
// (it would still hold the old events) and its rate limit counts, and forgets
// old emails.
// Every spec file calls it first, so no file depends on another one.
export function resetData() {
  rmSync(MAIL_DIR, { recursive: true, force: true });
  execFileSync('pnpm', ['--filter', '@event-booking/api', 'e2e:seed'], {
    // The URLs are set here, not inherited: the seed checks them again.
    env: {
      ...process.env,
      ...E2E_SECRETS,
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_CACHE_URL: TEST_CACHE_URL,
      REDIS_URL: TEST_LIMITER_URL,
    },
    stdio: 'pipe',
  });
}
