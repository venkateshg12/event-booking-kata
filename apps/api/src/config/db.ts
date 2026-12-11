import { PrismaPg } from '@prisma/adapter-pg';

import { DATABASE_URL } from '../constants/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

// The one Prisma client for the whole app. Only repositories use it.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: DATABASE_URL }),
});
