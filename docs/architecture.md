# Architecture

How the code is organised, and the rules each layer follows. The frontend's look is in [design.md](design.md).

The folder trees below are the **plan**, not what exists today.
Files are created **only when a test needs them**. Items marked **(later)** come after the core features (see [decisions.md](decisions.md), section 7).

_Last updated: 2026-12-11_

---

## Repository

```
event-booking-kata/
├── apps/
│   ├── api/            Express REST API
│   └── web/            React single-page app
├── packages/
│   └── shared/         Zod schemas and response types used by both apps
├── docs/               design notes; start at docs/README.md
├── prompts/            AI chat history
├── docker-compose.yml  dev and test PostgreSQL
└── README.md
```

---

## Backend (`apps/api`)

### Request flow

```
route  →  controller  →  service  →  repository  →  Prisma / PostgreSQL
```

| Layer          | Responsibility                                                                         | Must not                                      |
| -------------- | -------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Route**      | Connects a URL and method to a controller and its middleware.                          | Contain logic.                                |
| **Controller** | Validates with a shared Zod schema, calls one service, responds with `ok()`.           | Contain business rules or use Prisma.         |
| **Service**    | Holds the business rules, checked with `appAssert(condition, status, message, code?)`. | Touch `req` or `res`, or use Prisma directly. |
| **Repository** | The only layer that uses Prisma. An interface plus its Prisma implementation.          | Contain business rules.                       |

### Folder structure

```
apps/api/
├── prisma.config.ts
├── prisma/
│   ├── schema.prisma            User, Session, VerificationLink, Event, Booking, OutboxMessage, SentEmail
│   ├── migrations/
│   └── seed.ts                  creates the admin (`pnpm db:seed`); sample events later
├── src/
│   ├── app.ts                   builds the Express app (tests use this)
│   ├── server.ts                starts it listening, starts the jobs, shuts down gracefully
│   ├── worker.ts                `pnpm worker`: the outbox relay, the email workers and the cleanup on their own
│   ├── seed/                    seedAdmin.ts: a verified admin, used by prisma/seed.ts
│   │
│   ├── config/                  db.ts (Prisma client), redis.ts (Redis clients), deps.ts (real dependencies)
│   ├── constants/               env.ts, http.ts, appErrorCode.ts, verificationLinkType.ts
│   ├── routes/                  auth.route.ts, event.route.ts, booking.route.ts, admin.route.ts,
│   │                            dashboard.route.ts (Bull Board for admins, its CSP and retry-only guard)
│   ├── controllers/             auth, event, booking, admin controllers
│   ├── services/                auth, event, booking, admin services
│   ├── repositories/            user, session, verificationLink, event, booking, admin (sales), outbox,
│   │                            notification (what emails read), sentEmail, maintenance (the cleanup)
│   ├── middleware/              securityHeaders, authenticate, requireAdmin, errorHandler,
│   │                            notFound, rateLimit (one limit), routeLimits (the policy table per route)
│   ├── types/                   auth.types.ts, express.d.ts
│   │
│   ├── utils/
│   │   ├── api/                 apiEnvelope.ts: ok() and fail(); pageMeta.ts
│   │   ├── auth/                password, jwt, cookies, token, google
│   │   ├── cache/               Cache interface, Redis / memory / no cache, keys, single flight
│   │   ├── date/                durations and a clock tests can control
│   │   ├── email/               mailer interface, console and Gmail API mailers, templates
│   │   ├── errors/              AppError, appAssert
│   │   ├── health/              readiness.ts: what /api/health/ready reports
│   │   ├── process/             shutdown.ts: graceful shutdown for server.ts and worker.ts
│   │   ├── rateLimiter/         policies, sliding window, memory / Redis / resilient stores, client IP
│   │   └── resilience/          circuit breaker, used by the rate limiter and the cache
│   │
│   ├── jobs/                    background jobs (backend/background-jobs)
│   │   ├── payloads.ts          job names and their payloads (ids only, checked with Zod)
│   │   ├── queues.ts            the queues: which jobs, concurrency, attempts, backoff
│   │   ├── jobQueue.ts          JobQueue: BullMQ, or inline without Redis (in the background for requests)
│   │   ├── schedule.ts          the nightly cleanup: 03:00 UTC, and once at startup
│   │   ├── outbox/              relay.ts (outbox rows → queue), signal.ts (wake it after a write)
│   │   ├── processors/          what each job does: notifications, emailSend, authEmails, cleanup
│   │   ├── workers.ts           the BullMQ workers
│   │   └── start.ts             starts the relay, the workers and the cleanup (API process or worker.ts)
│   │
│   └── generated/prisma/        created by Prisma, never edited, not committed
│
└── test/
    ├── api/                     API tests against the test database
    ├── unit/                    service tests with fakes
    ├── contracts/               test suites every implementation must pass (rate-limit stores, caches)
    ├── repositories/            repository tests against the test database
    ├── redis/                   tests against the test Redis (port 6391)
    ├── e2e/                     the seed and API server for the browser tests
    └── fakes/                   in-memory repositories and other fakes
```

### Rules

- **Services depend on interfaces, not implementations.** Repositories, the password hasher, the mailer, Google verification and the clock are passed in. `config/deps.ts` builds the real ones; tests pass fakes.
- **No `catchError` wrapper**: Express 5 passes any error thrown in an async handler to `errorHandler` by itself.
- **One `errorHandler` handles every error**: `AppError` (from `appAssert`) becomes its own status, a Zod error becomes 400 with one entry per field, invalid JSON becomes 400, an address Express cannot decode becomes 400, anything else 500.
- **The NUL character is refused at the door** (`middleware/rejectNul.ts`): Postgres text cannot hold it, so a query string, body or address with one answers 400 before any route runs.
- **Every response uses the envelope** from `utils/api/apiEnvelope.ts`:
  ```jsonc
  { "status": "success", "data": { ... }, "meta": { ... } }   // ok(data, meta?)
  { "status": "error", "data": null, "errors": [ ... ] }      // fail(...errors)
  ```
  The exceptions are `GET /api/health`, which returns `{ "status": "ok" }`, and `GET /api/health/ready`, which returns each dependency's state (up, down or off), with 503 only when the database is down.
- **Same-time requests are settled by the database.** Booking takes seats with one conditional update ("only where seats ≥ n") inside a transaction; cancelling changes the status only where it is still confirmed, and returns seats only if that changed a row. Unique indexes back up the email and event-code checks (409, not 500).
- **Deleting an event is a soft delete** that cancels its confirmed bookings in the same transaction.
- **`constants/env.ts` stops the app at startup** if a required variable is missing.
- **Emails go through an outbox:** the booking and event repositories write an outbox row in the transaction that owes the email; the relay moves rows to the queue; processors read fresh data by id. No service knows the outbox exists ([backend/background-jobs](backend/background-jobs.md)).
- **Auth emails go straight to the queue:** the auth service adds a job with the user's id; the worker makes the link and sends it, so no token ever reaches Redis. The app gets its job queue from `startJobs` (`AppDeps.jobs`); without one, the job runs in the request.
- **Cache:** the event service reads the public list, search and event page through `Cache` (from `EventDeps`) and adds the seats live from `seatsFor`; create, update and delete bump the version. Redis failing is a miss. Without `REDIS_CACHE_URL` it is `noCache` ([backend/caching](backend/caching.md)).
- **Admin numbers** (`/api/admin/events`, `/stats`) are worked out from confirmed bookings on every request, never cached and never stored, in one snapshot transaction (E15).
- **Rate limiter:** Redis-backed (a Lua script per hit). If Redis fails, a circuit breaker switches to an in-memory store and retries Redis after 30 seconds. Without `REDIS_URL` it counts in memory. Every limit is in `utils/rateLimiter/policies.ts` ([backend/rate-limiting](backend/rate-limiting.md)).

---

## Shared package (`packages/shared`)

```
packages/shared/src/
├── auth.ts         register, login, forgot/reset password and Google schemas; PublicUser
├── event.ts        create, update, search and add-seats schemas; event response type
├── booking.ts      book-tickets and my-bookings schemas; booking response type
└── index.ts        exports everything
```

Response types never include a password or its hash. Dates are ISO strings.

---

## Frontend (`apps/web`)

Full plan: [frontend/architecture.md](frontend/architecture.md). In short:

```
page → feature component → feature hook (TanStack Query) → feature api function → lib/http.ts (Axios) → backend
```

```
apps/web/src/
├── app/          router (routes, guards, lazy admin/profile), layouts, providers, error pages
├── features/     auth, events, bookings, admin, profile — each with api/, hooks/, components/, pages/, index.ts
├── components/   ui/ (shadcn) and common/ (AlertPopup, EmptyState, Pagination…)
├── hooks/        usePopup, useEventFilters, useRerenderOnNewDay, useClockAtStarts
├── lib/          http.ts (Axios + refresh-and-retry), apiError.ts, queryClient.ts
├── utils/        format/ — dates, prices (paise → rupees), seats
├── constants/    categories, config
└── test/         MSW server and handlers, factories, render helpers
```

### Rules

- **One hook per API call.** Components call hooks, never Axios.
- **Features import each other only through `index.ts`**; shared folders never import features. ESLint enforces both.
- **One Axios instance** in `lib/http.ts`. On a 401 it refreshes once and retries; other requests wait for that refresh; if it fails, the session is cleared.
- **Zustand holds only the logged-in user** and whether the first session check is done. Server data lives in TanStack Query.
- **Filters, page, sort and tabs live in the URL.**
- **Route guards are layout routes in `app/router/routes.tsx`**, not checks inside pages.

---

## Not planned

The brief does not ask for these, so they are left out:

- Image uploads
- Online payments
