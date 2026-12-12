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
