// The browser tests wipe and refill the database they run on. This is the one
// check that keeps that away from dev (5440) and from anything hosted: the URL
// must be the test database (docker-compose db-test), exactly.
const HOSTS = ['localhost', '127.0.0.1'];
const PORT = '5441';
const DATABASE = '/event_booking_test';

const REFUSED =
  'Refusing to run: the end-to-end seed only runs against the test database (localhost:5441/event_booking_test).';

// Throws unless `url` is the test database. The message never contains the URL, so no password leaks.
export function assertTestDatabase(url: string | undefined): void {
  let parsed: URL;
  try {
    parsed = new URL(url ?? '');
  } catch {
    throw new Error(REFUSED);
  }

  const isPostgres = parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:';
  const isTestDatabase =
    isPostgres &&
    HOSTS.includes(parsed.hostname) &&
    parsed.port === PORT &&
    parsed.pathname === DATABASE;

  if (!isTestDatabase) throw new Error(REFUSED);
}

// The seed also empties the e2e API's cache. Only the test Redis
// (docker-compose redis-test), database 2: the API tests use 0 and the e2e
// rate limiter 1.
const CACHE_PORT = '6391';
const CACHE_DATABASE = '/2';
const CACHE_REFUSED =
  'Refusing to run: the end-to-end seed only empties the test cache (localhost:6391/2).';

// Throws unless `url` is the test cache. The message never contains the URL.
export function assertTestCache(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(CACHE_REFUSED);
  }

  const isTestCache =
    parsed.protocol === 'redis:' &&
    HOSTS.includes(parsed.hostname) &&
    parsed.port === CACHE_PORT &&
    parsed.pathname === CACHE_DATABASE;

  if (!isTestCache) throw new Error(CACHE_REFUSED);
}

// The seed also empties the e2e API's rate limit counts and queues, or a run
// soon after another starts with the login limit used up. Only the test Redis,
// database 1: never the dev Redis, never the API tests' database 0.
const LIMITER_DATABASE = '/1';
const LIMITER_REFUSED =
  'Refusing to run: the end-to-end seed only empties the test rate limiter (localhost:6391/1).';

// Throws unless `url` is the e2e rate limiter. The message never contains the URL.
export function assertTestLimiter(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(LIMITER_REFUSED);
  }

  const isTestLimiter =
    parsed.protocol === 'redis:' &&
    HOSTS.includes(parsed.hostname) &&
    parsed.port === CACHE_PORT &&
    parsed.pathname === LIMITER_DATABASE;

  if (!isTestLimiter) throw new Error(LIMITER_REFUSED);
}
