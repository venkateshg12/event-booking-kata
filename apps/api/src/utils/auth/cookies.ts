import type { CookieOptions, Response } from 'express';

import { NODE_ENV } from '../../constants/env.js';
import { THIRTY_DAYS_MS } from '../date/date.js';

export const REFRESH_PATH = '/api/auth/refresh';

const base: CookieOptions = {
  httpOnly: true, // JavaScript can't read it
  sameSite: 'lax', // not sent from other websites' forms
  secure: NODE_ENV === 'production', // HTTPS only when live
};

export const setAuthCookies = (res: Response, accessToken: string, refreshToken: string) => {
  // The cookie lives 30 days, but the token inside it expires after 15 minutes.
  // That way logout can still tell which session to delete.
  res.cookie('accessToken', accessToken, { ...base, maxAge: THIRTY_DAYS_MS });
  // Sent only to the refresh endpoint, never with normal requests.
  res.cookie('refreshToken', refreshToken, { ...base, maxAge: THIRTY_DAYS_MS, path: REFRESH_PATH });
};

export const clearAuthCookies = (res: Response) => {
  res.clearCookie('accessToken', base);
  res.clearCookie('refreshToken', { ...base, path: REFRESH_PATH });
};
