import bcrypt from 'bcrypt';

import { NODE_ENV } from '../../constants/env.js';

// An interface, so unit tests can use a fast fake instead of bcrypt.
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  compare(password: string, hash: string): Promise<boolean>;
}

// Fewer rounds in tests only, to keep them fast.
const ROUNDS = NODE_ENV === 'test' ? 4 : 12;

export const bcryptHasher: PasswordHasher = {
  hash: (password) => bcrypt.hash(password, ROUNDS),
  compare: (password, hash) => bcrypt.compare(password, hash),
};
