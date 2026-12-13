// Reads a variable once at startup. A missing required variable stops the
// app immediately with a clear message, instead of failing later.
const getEnv = (key: string, defaultValue?: string) => {
  const value = process.env[key] || defaultValue;

  if (value === undefined) {
    throw new Error(`Missing environment variable ${key}`);
  }

  return value;
};

export const NODE_ENV = getEnv('NODE_ENV', 'development');
export const PORT = getEnv('PORT', '4000');
export const DATABASE_URL = getEnv('DATABASE_URL');
export const JWT_SECRET = getEnv('JWT_SECRET');
export const JWT_REFRESH_SECRET = getEnv('JWT_REFRESH_SECRET');

// Where the links in emails point to.
export const CLIENT_URL = getEnv('CLIENT_URL', 'http://localhost:5173');

// One Google OAuth client does both "Sign in with Google" and sending email.
// All optional: without them, sign-in is off and emails are printed in the terminal.
export const GOOGLE_CLIENT_ID = getEnv('GOOGLE_CLIENT_ID', '');
export const GOOGLE_CLIENT_SECRET = getEnv('GOOGLE_CLIENT_SECRET', '');
export const GMAIL_SENDER_REFRESH_TOKEN = getEnv('GMAIL_SENDER_REFRESH_TOKEN', '');
export const GMAIL_SENDER_EMAIL = getEnv('GMAIL_SENDER_EMAIL', '');

// Redis (backend/overview). Optional: without REDIS_URL the rate limiter counts in
// memory, per process; without REDIS_CACHE_URL nothing is cached.
export const REDIS_URL = getEnv('REDIS_URL', '');
export const REDIS_CACHE_URL = getEnv('REDIS_CACHE_URL', '');

// The outbox relay and the job workers run inside the API process unless
// this is "false"; then `pnpm worker` runs them on their own (backend/background-jobs §6).
export const START_WORKER_IN_API = getEnv('START_WORKER_IN_API', 'true') !== 'false';

// How many proxies stand in front of the API (Vercel's rewrite, Render's
// proxy). Express then reads the user's address from X-Forwarded-For. Never
// "true": a client could then pick its own address.
export const TRUST_PROXY = Number(getEnv('TRUST_PROXY', '0'));
