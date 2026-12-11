import { createHash, randomBytes } from 'node:crypto';

// The user gets the token by email; the database only keeps its hash.
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const createToken = () => {
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: hashToken(token) };
};
