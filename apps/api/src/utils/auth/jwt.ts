import jwt from 'jsonwebtoken';

import { JWT_REFRESH_SECRET, JWT_SECRET } from '../../constants/env.js';
import type { Role } from '../../types/auth.types.js';

export type AccessTokenPayload = { userId: string; sessionId: string; role: Role };
export type RefreshTokenPayload = { sessionId: string; jti: string };

// The algorithm is fixed, and each token has its own secret and audience,
// so one kind of token can never be used as the other.
const ALGORITHM = 'HS256';

export const signAccessToken = ({ userId, sessionId, role }: AccessTokenPayload) =>
  jwt.sign({ userId, sessionId, role }, JWT_SECRET, {
    algorithm: ALGORITHM,
    audience: 'access',
    expiresIn: '15m',
  });

export const signRefreshToken = ({ sessionId, jti }: RefreshTokenPayload) =>
  jwt.sign({ sessionId }, JWT_REFRESH_SECRET, {
    algorithm: ALGORITHM,
    audience: 'refresh',
    expiresIn: '30d',
    jwtid: jti,
  });

const verify = <T>(token: string, secret: string, audience: string, ignoreExpiration = false) => {
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: [ALGORITHM],
      audience,
      ignoreExpiration,
    }) as T;
    return { payload, expired: false };
  } catch (error) {
    return { payload: null, expired: error instanceof jwt.TokenExpiredError };
  }
};

export const verifyAccessToken = (token: string) =>
  verify<AccessTokenPayload>(token, JWT_SECRET, 'access');

// Whose session an old token was: logout deletes it, and the start-up check
// asks whether it can still be refreshed.
export const readExpiredAccessToken = (token: string) =>
  verify<AccessTokenPayload>(token, JWT_SECRET, 'access', true);

export const verifyRefreshToken = (token: string) =>
  verify<RefreshTokenPayload>(token, JWT_REFRESH_SECRET, 'refresh');
