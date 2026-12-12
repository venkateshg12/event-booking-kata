// Run with `pnpm db:seed:demo`, only when you want sample events to look at.
// Never run by `pnpm db:seed`. Safe to run more than once.
import { prisma } from '../src/config/db.js';
import { assertDemoSeedAllowed, seedDemoEvents } from '../src/seed/seedDemoEvents.js';

assertDemoSeedAllowed(process.env);

const { created, existing } = await seedDemoEvents();
console.log(`Demo events: ${created} added, ${existing} already there.`);
await prisma.$disconnect();
