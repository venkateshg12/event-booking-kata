import {
  changePasswordSchema,
  emailSchema,
  googleAuthSchema,
  loginInSchema,
  registerSchema,
  resetPasswordSchema,
  updateNameSchema,
} from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CREATED, OK, UNAUTHORIZED } from '../constants/http.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, setAuthCookies } from '../utils/auth/cookies.js';
import { readExpiredAccessToken } from '../utils/auth/jwt.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { clearOnSuccess } from '../middleware/rateLimit.js';

type Handler =
  | 'register'
  | 'login'
  | 'google'
  | 'verifyEmail'
  | 'resendActivation'
  | 'forgotPassword'
  | 'resetPassword'
  | 'refresh'
  | 'logout'
  | 'session'
  | 'me'
  | 'updateName'
  | 'changePassword';

type AuthController = Record<Handler, RequestHandler>;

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
    await clearOnSuccess(res); // a user who mistyped starts fresh (backend/rate-limiting §2)
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  google: async (req, res) => {
    const { credential } = googleAuthSchema.parse(req.body);
    const { user, accessToken, refreshToken } = await auth.loginWithGoogle(
      credential,
      req.get('user-agent'),
    );
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  verifyEmail: async (req, res) => {
    const { user, accessToken, refreshToken } = await auth.verifyEmail(
      String(req.params.token),
      req.get('user-agent'),
    );
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  resendActivation: async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    res.status(OK).json(ok(await auth.resendActivation(email)));
  },

  forgotPassword: async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    res.status(OK).json(ok(await auth.forgotPassword(email)));
  },

  resetPassword: async (req, res) => {
    const { password } = resetPasswordSchema.parse(req.body);
    res.status(OK).json(ok(await auth.resetPassword(String(req.params.token), password)));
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

  // Never fails for a guest, so a first visit makes no failing request.
  // It never touches cookies, even dead ones: clearing them could land after a
  // sign-in and wipe its new ones. They are rejected everywhere anyway.
  session: async (req, res) => {
    const token: unknown = req.cookies?.accessToken;
    const user = typeof token === 'string' ? await auth.sessionUser(token) : null;
    res.status(OK).json(ok({ user }));
  },

  me: async (req, res) => {
    // authenticate has already checked the token and set req.userId.
    res.status(OK).json(ok(await auth.getUser(req.userId!)));
  },

  updateName: async (req, res) => {
    const { name } = updateNameSchema.parse(req.body);
    res.status(OK).json(ok(await auth.updateName(req.userId!, name)));
  },

  changePassword: async (req, res) => {
    const data = changePasswordSchema.parse(req.body);
    await auth.changePassword(req.userId!, req.sessionId!, data);
    await clearOnSuccess(res); // the wrong tries before it are forgotten
    res.status(OK).json(ok(null));
  },
});
