import { loginInSchema, registerSchema } from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CREATED, OK, UNAUTHORIZED } from '../constants/http.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, setAuthCookies } from '../utils/auth/cookies.js';
import { readExpiredAccessToken } from '../utils/auth/jwt.js';
import { appAssert } from '../utils/errors/appAssert.js';

type AuthController = Record<'register' | 'login' | 'refresh' | 'logout' | 'me', RequestHandler>;

export const createAuthController = (auth: AuthService): AuthController => ({
  register: async (req, res) => {
    // Throws a ZodError on bad input; errorHandler turns it into a 400.
    const data = registerSchema.parse(req.body);
    const user = await auth.register(data);
    res.status(CREATED).json(ok(user));
  },

  login: async (req, res) => {
    const data = loginInSchema.parse({ ...req.body, userAgent: req.get('user-agent') });
    const { user, accessToken, refreshToken } = await auth.login(data);
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  refresh: async (req, res) => {
    const token: unknown = req.cookies?.refreshToken;
    appAssert(
      typeof token === 'string',
      UNAUTHORIZED,
      'Please log in again',
      appErrorCode.InvalidAccessToken,
    );

    const { accessToken, refreshToken } = await auth.refresh(token);
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(null));
  },

  // Always succeeds, even if the login has already expired.
  logout: async (req, res) => {
    const token: unknown = req.cookies?.accessToken;
    if (typeof token === 'string') {
      const { payload } = readExpiredAccessToken(token);
      if (payload) await auth.logout(payload.sessionId);
    }
    clearAuthCookies(res);
    res.status(OK).json(ok(null));
  },

  me: async (req, res) => {
    // authenticate has already checked the token and set req.userId.
    res.status(OK).json(ok(await auth.getUser(req.userId!)));
  },
});
