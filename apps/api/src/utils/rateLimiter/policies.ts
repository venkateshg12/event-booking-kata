import type { Policy } from './types.js';

// Every limit, and nowhere else (backend/rate-limiting §2). Keys: IP for guests, user
// id after login, a hash of the email where one is sent.
const MIN = 60_000;
const HOUR = 60 * MIN;

export const POLICY_NAMES = [
  'api',
  'login',
  'login-ip',
  'register',
  'email-send',
  'email-send-ip',
  'token',
  'google',
  'refresh',
  'booking',
  'admin-write',
  'password-change',
] as const;
export type PolicyName = (typeof POLICY_NAMES)[number];
export type Policies = Record<PolicyName, Policy>;

const policy = (name: PolicyName, limit: number, windowMs: number): Policy => ({
  name,
  limit,
  windowMs,
});

export const defaultPolicies: Policies = {
  api: policy('api', 300, MIN), // every /api route but health, per IP
  login: policy('login', 5, 15 * MIN), // per IP + email; a success clears it
  'login-ip': policy('login-ip', 30, 15 * MIN), // per IP, across emails
  register: policy('register', 5, HOUR),
  'email-send': policy('email-send', 3, HOUR), // per email; never a 429
  'email-send-ip': policy('email-send-ip', 10, HOUR),
  token: policy('token', 10, 15 * MIN), // activation and reset links
  google: policy('google', 20, 15 * MIN),
  refresh: policy('refresh', 60, MIN),
  booking: policy('booking', 20, MIN), // per user: book and cancel
  'admin-write': policy('admin-write', 60, MIN), // per user
  'password-change': policy('password-change', 5, 15 * MIN), // per user; a success clears it
};

// The same policies with every limit multiplied: for the API tests (which
// make many requests from one address) and the end-to-end server.
export const relaxed = (policies: Policies, times: number, keep: PolicyName[] = []): Policies =>
  Object.fromEntries(
    POLICY_NAMES.map((name) => [
      name,
      keep.includes(name)
        ? policies[name]
        : { ...policies[name], limit: policies[name].limit * times },
    ]),
  ) as Policies;
