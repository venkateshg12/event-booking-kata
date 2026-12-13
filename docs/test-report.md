# Test report

Numbers from a local run on 2026-12-13 (Linux under WSL 2, Node 22.23.4, pnpm 11.10.0, PostgreSQL 18.7, Redis 8.12.2).

## Results

| Suite                          | Tool                   | Files | Tests | Result     |
| ------------------------------ | ---------------------- | ----- | ----- | ---------- |
| `packages/shared`              | Vitest                 | 4     | 121   | all passed |
| `apps/api`                     | Vitest and Supertest   | 64    | 804   | all passed |
| `apps/web`                     | Vitest and MSW (jsdom) | 49    | 626   | all passed |
| `apps/web` production bundle   | Vitest                 | 1     | 4     | all passed |
| Browser tests (`apps/web/e2e`) | Playwright (Chromium)  | 24    | 95    | all passed |

`pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build` also passed. No test is skipped.

## How to run them

The tests use their own database (port 5441, kept in memory) and Redis (port 6391), never the development ones.

```bash
docker compose up -d --wait db-test redis-test
pnpm install
DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
pnpm test        # shared, api, web and the bundle check
pnpm coverage    # the same Vitest suites, with coverage
```

The browser tests build the web app and start the API themselves:

```bash
pnpm --filter @event-booking/web exec playwright install chromium
pnpm --filter @event-booking/web e2e
```

The test database is emptied when its container restarts, so run the `db:deploy` line again after that.

## Coverage

From `pnpm coverage` (V8). Every source file counts, tested or not. The generated Prisma client and the tests' own helpers are left out. The browser tests add nothing to these numbers.

| Package  | Statements         | Branches         | Functions        | Lines              |
| -------- | ------------------ | ---------------- | ---------------- | ------------------ |
| `api`    | 95.25% (1505/1580) | 89.20% (537/602) | 94.65% (443/468) | 96.24% (1359/1412) |
| `web`    | 95.85% (1387/1447) | 94.77% (726/766) | 94.27% (543/576) | 95.96% (1236/1288) |
| `shared` | 98.11% (52/53)     | 0% (0/2)         | 87.50% (7/8)     | 98.11% (52/53)     |

`shared` is mostly schema declarations. The few lines and branches its own tests miss are also run by the API and web tests, which coverage counts separately.

## What the tests check

- **Rules of booking:** seat limits, several people booking the last seats at once, double clicks and repeated `Idempotency-Key` headers, cancelling twice.
- **The API over HTTP** against a real PostgreSQL: auth, events, bookings, admin, rate limits, caching, security headers and bad input.
- **Redis going away:** rate limiting, caching and jobs are tested with Redis unreachable.
- **The web app** with a fake API: pages, forms, loading, empty and error states.
- **The browser:** the main journeys against the real API and the built web app, and the top bar at 320 px. 17 of the 24 files also run automated accessibility checks (axe).
- **The build:** no JavaScript file over 500 kB, and a guest's first load stays under 230 kB gzipped.

## What is not covered

- **Real outside services.** Google sign-in verification (`apps/api/src/utils/auth/google.ts`) and Google's button script (`apps/web/src/features/auth/google/loadGsi.ts`) are replaced by fakes, and no test sends a real email through Gmail.
- **Process entry points:** `apps/api/src/server.ts`, `apps/api/src/worker.ts` and `apps/web/src/main.tsx` show as uncovered. The browser tests start the API through `apps/api/test/e2e/server.ts`, not `server.ts`.
- **Parts of the shadcn/ui components** that the app does not use (`apps/web/src/components/ui/`).
- **Other browsers.** Playwright runs Chromium only, and no real phone or screen reader was used.
- **Load and performance.** Nothing measures how many requests the API can take.
- **The live site.** The app is deployed, but no automated test runs against the hosted copy.
- **How emails look** in real mail programs. Tests check their text and HTML, not their appearance.
- **Visual regressions.** No test compares screenshots.
