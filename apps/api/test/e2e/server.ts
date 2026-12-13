// `pnpm --filter @event-booking/api e2e:server`: the API for the browser tests.
// It is the real app, with its background jobs, and two differences: emails
// (auth and booking ones) are saved to files, and every rate limit but the
// login one is 100 times looser, so the browser tests only meet the limit
// they test (e2e/rate-limit.spec.ts).
import { assertTestDatabase } from './guard.js';

// Before anything else is loaded: no test run can ever serve the dev database.
assertTestDatabase(process.env.DATABASE_URL);
const mailDir = process.env.E2E_MAIL_DIR;
if (!mailDir) throw new Error('Set E2E_MAIL_DIR: the folder the emails are written to.');

const { createApp } = await import('../../src/app.js');
const { createDeps } = await import('../../src/config/deps.js');
const { fileMailer } = await import('./mail.js');
const { defaultPolicies, relaxed } = await import('../../src/utils/rateLimiter/policies.js');

const { startJobs } = await import('../../src/jobs/start.js');

const port = Number(process.env.PORT ?? '4100');
const deps = { ...createDeps(), mailer: fileMailer(mailDir) };
// The booking and auth emails go through the outbox and the queues, like in
// the real API, into the same folder.
const jobs = startJobs(deps);
createApp({
  ...deps,
  jobs,
  rateLimits: { ...deps.rateLimits, policies: relaxed(defaultPolicies, 100, ['login']) },
}).listen(port, (error) => {
  if (error) throw error;
  console.log(`End-to-end API listening on http://localhost:${port}`);
});
