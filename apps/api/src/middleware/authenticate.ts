import { appErrorCode } from '../constants/appErrorCode.js';
import { UNAUTHORIZED } from '../constants/http.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import { verifyAccessToken } from '../utils/auth/jwt.js';
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { catchError } from '../utils/errors/catchError.js';

export const authenticate = (sessions: SessionRepository, clock: Clock) =>
  catchError(async (req, _res, next) => {
    const token: unknown = req.cookies?.accessToken;
    appAssert(
      typeof token === 'string',
      UNAUTHORIZED,
      'Not logged in',
      appErrorCode.InvalidAccessToken,
    );

    const { payload, expired } = verifyAccessToken(token);
    appAssert(
      payload,
      UNAUTHORIZED,
      expired ? 'Token expired' : 'Invalid token',
      expired ? appErrorCode.TokenExpired : appErrorCode.InvalidAccessToken,
    );

    // A valid token isn't enough: the session must still exist, so that
    // logout takes effect immediately.
    const session = await sessions.findById(payload.sessionId);
    appAssert(
      session && session.expiresAt > clock(),
      UNAUTHORIZED,
      'Session expired',
      appErrorCode.InvalidAccessToken,
    );

    req.userId = payload.userId;
    req.sessionId = payload.sessionId;
    req.role = payload.role;
    next();
  });
