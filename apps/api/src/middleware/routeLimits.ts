import type { Request, RequestHandler } from 'express';

import { OK } from '../constants/http.js';
import { ACTIVATION_SENT, RESET_SENT } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { clientIp } from '../utils/rateLimiter/clientIp.js';
import type { Policies } from '../utils/rateLimiter/policies.js';
import type { RateLimitStore } from '../utils/rateLimiter/types.js';
import { createRateLimit, emailKey } from './rateLimit.js';

// The policy table (backend/rate-limiting §2) as middleware, one entry per kind of route.
export type RouteLimits = {
  api: RequestHandler;
  login: RequestHandler[];
  register: RequestHandler;
  forgotPassword: RequestHandler[];
  resendActivation: RequestHandler[];
  token: RequestHandler;
  google: RequestHandler;
  refresh: RequestHandler;
  booking: RequestHandler;
  adminWrite: RequestHandler;
  passwordChange: RequestHandler;
};

// The usual reply of a route that never says whether an account exists.
const sameReply =
  (message: string): RequestHandler =>
  (_req, res) => {
    res.status(OK).json(ok({ message }));
  };

export function createRouteLimits(store: RateLimitStore, policies: Policies): RouteLimits {
  const limit = createRateLimit(store);
  const byUser = (req: Request) => req.userId; // after authenticate
  // login: the IP and the email together, so one person mistyping is not
  // blocked by someone else's guesses from the same network.
  const ipAndEmail = (req: Request) => {
    const email = emailKey(req);
    return email && `${clientIp(req.ip)}:${email}`;
  };
  // email-send: checked per IP first (a 429 there reveals nothing), then
  // per email with the route's usual reply.
  const emailSend = (message: string) => [
    limit(policies['email-send-ip']),
    limit(policies['email-send'], emailKey, { whenLimited: sameReply(message) }),
  ];

  const api = limit(policies.api);

  return {
    // Every /api route except /api/health*.
    api: (req, res, next) =>
      req.path === '/health' || req.path.startsWith('/health/') ? next() : api(req, res, next),
    login: [limit(policies.login, ipAndEmail, { clearable: true }), limit(policies['login-ip'])],
    register: limit(policies.register),
    forgotPassword: emailSend(RESET_SENT),
    resendActivation: emailSend(ACTIVATION_SENT),
    token: limit(policies.token),
    google: limit(policies.google),
    refresh: limit(policies.refresh),
    booking: limit(policies.booking, byUser),
    adminWrite: limit(policies['admin-write'], byUser),
    passwordChange: limit(policies['password-change'], byUser, { clearable: true }),
  };
}
