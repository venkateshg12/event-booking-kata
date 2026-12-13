import { prisma } from './config/db.js';
import { createJobDeps } from './config/deps.js';
import { startJobs } from './jobs/start.js';
import { createShutdown } from './utils/process/shutdown.js';

// `pnpm worker`: the outbox relay, the email workers and the cleanup on
// their own, for a host that allows a background worker (set
// START_WORKER_IN_API=false on the API). A crash in email code then can't
// take the API down.

try {
  await prisma.$queryRaw`SELECT 1`;
} catch (error) {
  console.error('Cannot reach the database. Check DATABASE_URL.', error);
  process.exit(1);
}

const jobs = startJobs(createJobDeps());
console.log('Worker running: outbox relay, email jobs and the nightly cleanup');

// Stop the relay, let running jobs finish, then close the database.
const shutdown = createShutdown({
  steps: [
    ['jobs', () => jobs.stop()],
    ['database', () => prisma.$disconnect()],
  ],
  exit: (code) => process.exit(code),
});

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
