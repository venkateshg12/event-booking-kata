// `pnpm --filter @event-booking/api e2e:server`: the API for the browser tests.
// It is the real app, with one difference: emails are saved to files.
import { assertTestDatabase } from './guard.js';

// Before anything else is loaded: no test run can ever serve the dev database.
assertTestDatabase(process.env.DATABASE_URL);
const mailDir = process.env.E2E_MAIL_DIR;
if (!mailDir) throw new Error('Set E2E_MAIL_DIR: the folder the emails are written to.');

const { createApp } = await import('../../src/app.js');
const { createDeps } = await import('../../src/config/deps.js');
const { fileMailer } = await import('./mail.js');

const port = Number(process.env.PORT ?? '4100');
createApp({ ...createDeps(), mailer: fileMailer(mailDir) }).listen(port, (error) => {
  if (error) throw error;
  console.log(`End-to-end API listening on http://localhost:${port}`);
});
