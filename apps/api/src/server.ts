import { createApp } from './app.js';
import { prisma } from './config/db.js';
import { createDeps } from './config/deps.js';
import { PORT, START_WORKER_IN_API } from './constants/env.js';
import { startJobs } from './jobs/start.js';
import { createShutdown } from './utils/process/shutdown.js';

// Entry point: the only file that starts listening. Everything else
// lives in createApp() so tests never need a running server.

// Fail fast: don't accept requests if the database can't be reached.
try {
  await prisma.$queryRaw`SELECT 1`;
} catch (error) {
  console.error('Cannot reach the database. Check DATABASE_URL.', error);
  process.exit(1);
}

const deps = createDeps();
// The outbox relay, the email workers and the cleanup run here too, unless
// `pnpm worker` runs them (backend/background-jobs §6); then the API only adds jobs.
const jobs = startJobs(deps, { runWorkers: START_WORKER_IN_API });

const server = createApp({ ...deps, jobs }).listen(Number(PORT), (error) => {
  // Express 5 passes startup errors (such as the port being in use) here.
  if (error) throw error;
  console.log(`API listening on http://localhost:${PORT}`);
});

// On shutdown (Ctrl+C, or the host restarting us): stop taking requests and
// let the running ones finish, stop the relay and let running jobs finish,
// then close the Redis and database connections. At most 10 seconds.
const shutdown = createShutdown({
  steps: [
    [
      'server',
      () => new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
    ],
    ['jobs', () => jobs.stop()],
    ['redis', async () => deps.close?.()],
    ['database', () => prisma.$disconnect()],
  ],
  exit: (code) => process.exit(code),
});

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
