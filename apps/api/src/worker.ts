import { prisma } from './config/db.js';
import { createJobDeps } from './config/deps.js';
import { startJobs } from './jobs/start.js';

// `pnpm worker`: the outbox relay and the email workers on their own, for a
// host that allows a background worker (set START_WORKER_IN_API=false on
// the API). A crash in email code then can't take the API down.

try {
  await prisma.$queryRaw`SELECT 1`;
} catch (error) {
  console.error('Cannot reach the database. Check DATABASE_URL.', error);
  process.exit(1);
}

const jobs = startJobs(createJobDeps());
console.log('Worker running: outbox relay and email jobs');

const shutdown = async (signal: string) => {
  console.log(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref();
  await jobs.stop();
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
