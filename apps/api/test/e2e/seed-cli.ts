// `pnpm --filter @event-booking/api e2e:seed`: run by the browser tests before each spec file.
import { prisma } from '../../src/config/db.js';
import { runE2eSeed } from './seed.js';

try {
  await runE2eSeed();
  console.log('End-to-end data ready.');
} finally {
  await prisma.$disconnect();
}
