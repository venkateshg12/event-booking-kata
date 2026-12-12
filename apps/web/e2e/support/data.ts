import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

import { E2E_SECRETS, MAIL_DIR, TEST_DATABASE_URL } from './env';

// Puts the test database back to the seed data and forgets old emails.
// Every spec file calls it first, so no file depends on another one.
export function resetData() {
  rmSync(MAIL_DIR, { recursive: true, force: true });
  execFileSync('pnpm', ['--filter', '@event-booking/api', 'e2e:seed'], {
    // DATABASE_URL is set here, not inherited: the seed checks it again.
    env: { ...process.env, ...E2E_SECRETS, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
