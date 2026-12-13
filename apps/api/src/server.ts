import { createApp } from './app.js';
import { prisma } from './config/db.js';
import { createDeps } from './config/deps.js';
import { PORT, START_WORKER_IN_API } from './constants/env.js';
import { startJobs } from './jobs/start.js';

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
const server = createApp(deps).listen(Number(PORT), (error) => {
  // Express 5 passes startup errors (such as the port being in use) here.
  if (error) throw error;
  console.log(`API listening on http://localhost:${PORT}`);
});

// The outbox relay and the email workers, unless `pnpm worker` runs them
// (platform/03 §6).
const jobs = START_WORKER_IN_API ? startJobs(deps) : null;

// On shutdown (Ctrl+C, or the host restarting us): stop taking new requests,
// let the running ones finish, stop the jobs, then close the database
// connection.
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);

  server.close(async () => {
    await jobs?.stop();
    await prisma.$disconnect();
    process.exit(0);
  });

  // Don't hang forever if a request never finishes.
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
