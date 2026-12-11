// Run with `pnpm db:seed`. Safe to run more than once.
import { credentialSchema } from '@event-booking/shared';

import { prisma } from '../src/config/db.js';
import { seedAdmin } from '../src/seed/seedAdmin.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env');
}

// The same rules as registering: lowercases the email, so login finds it.
const { email, password } = credentialSchema.parse({
  email: ADMIN_EMAIL,
  password: ADMIN_PASSWORD,
});

await seedAdmin({ name: 'Admin', email, password });
console.log(`Admin ready: ${email}`);
await prisma.$disconnect();
