import type { PublicUser, RegisterSchema } from '@event-booking/shared';

import { CONFLICT } from '../constants/http.js';
import type { UserRecord, UserRepository } from '../repositories/user.repository.js';
import type { PasswordHasher } from '../utils/auth/password.js';
import { appAssert } from '../utils/errors/appAssert.js';

// Everything the service needs, passed in from outside so tests can use fakes.
export type AuthDeps = {
  users: UserRepository;
  hasher: PasswordHasher;
};

// Never send the password hash to the client.
const toPublicUser = ({ id, name, email, role, createdAt }: UserRecord): PublicUser => ({
  id,
  name,
  email,
  role,
  createdAt: createdAt.toISOString(),
});

export function createAuthService({ users, hasher }: AuthDeps) {
  return {
    async register({ name, email, password }: RegisterSchema) {
      appAssert(!(await users.findByEmail(email)), CONFLICT, 'Email is already registered');

      const passwordHash = await hasher.hash(password);
      const user = await users.create({ name, email, passwordHash });
      return toPublicUser(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
