import { prisma } from '../config/db.js';
import { upsertAdmin } from '../repositories/user.repository.js';
import { bcryptHasher } from '../utils/auth/password.js';

type Admin = { name: string; email: string; password: string };

// Creates the admin, or turns the account with that email into the admin.
export async function seedAdmin({ name, email, password }: Admin) {
  const passwordHash = await bcryptHasher.hash(password);
  await upsertAdmin(prisma, { name, email, passwordHash });
}
