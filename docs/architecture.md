# Architecture

Where things are, what must always be true and where the layers meet. Business rules are in [decisions.md](decisions.md), the reasons behind the main choices in [adr/](adr/), and the frontend's look in [design.md](design.md).

## The problem and the shape of the answer

Visitors browse events, users book seats and admins run events. The hard parts are selling each seat once, repeating a request safely and not losing the emails that follow.

A React single-page app calls an Express REST API on the same origin. PostgreSQL is the only record of users, events and bookings, and it settles same-time requests. Redis is optional and holds what can be lost or rebuilt: rate limit counts, job queues and cached event details.

## Codemap

```
apps/api/                REST API
apps/web/                React app
packages/shared/         Zod input schemas and response types, used by both
docs/                    design notes; start at docs/README.md
prompts/                 AI chat history
docker-compose.yml       PostgreSQL and Redis for development and tests
```

### API (`apps/api/src`)

A request goes `route → controller → service → repository → Prisma → PostgreSQL`.

| Looking for                  | Where                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| How the app is put together  | `app.ts` (`createApp`), `config/deps.ts` (`createDeps`), `server.ts`, `worker.ts`                 |
| URLs and their middleware    | `routes/`                                                                                         |
| Input validation and replies | `controllers/`, with the schemas from `packages/shared`                                           |
| Business rules               | `services/`: auth, event, booking, admin                                                          |
| Database queries             | `repositories/`; booking and cancelling are in `booking.repository.ts`                            |
| Sign-in and admin checks     | `middleware/authenticate.ts`, `middleware/requireAdmin.ts`, `utils/auth/`                         |
| Errors                       | `utils/errors/` (`AppError`, `appAssert`), `middleware/errorHandler.ts`                           |
| Rate limits                  | `utils/rateLimiter/` (`policies.ts` has every limit), `middleware/rateLimit.ts`, `routeLimits.ts` |
| Cache                        | `utils/cache/`, used by `services/event.service.ts`                                               |
| Surviving a dead Redis       | `utils/resilience/circuitBreaker.ts`                                                              |
| Emails                       | `jobs/` (`outbox/relay.ts`, `queues.ts`, `processors/`), `utils/email/`                           |
| Seeds                        | `seed/`, run through `prisma/seed.ts` and `seed-demo.ts`                                          |

Tests are in `apps/api/test/`: `api/` over HTTP, `unit/` with fakes, `repositories/` against the database, `redis/` against the test Redis, `contracts/` for interfaces with several implementations, and `e2e/` for the browser tests' server and seed.

### Web app (`apps/web/src`)

Data goes `page → component → hook (TanStack Query) → api function → lib/http.ts → API`.

| Looking for              | Where                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| Routes, guards, layouts  | `app/router/`, `app/layouts/`                                                              |
| A screen                 | `features/<auth, events, bookings, admin, profile>/pages/`                                 |
| Calls to the API         | each feature's `api/`                                                                      |
| Refresh and retry on 401 | `lib/http.ts`                                                                              |
| The signed-in user       | `features/auth/store/`, `features/auth/session/`                                           |
| Shared pieces            | `components/common/`, `components/filters/`, `components/ui/` (shadcn), `hooks/`, `utils/` |
| Test helpers             | `test/` (MSW server, fake APIs, factories, `renderApp`)                                    |

Browser tests are in `apps/web/e2e/`. More in [frontend/architecture.md](frontend/architecture.md).

## Invariants

- **Seats are never oversold.** They are taken by one conditional update inside the booking's transaction ([ADR 1](adr/0001-take-seats-with-a-conditional-update.md)). Cancelling returns seats only if it changed a confirmed booking.
- **The server decides price, seats and time.** A client sends an event and a ticket count. The total is worked out from the stored price and kept on the booking.
- **Seats change only by booking, cancelling and adding seats**, and by deleting an event, which cancels its bookings. An edit cannot change them.
- **Deleting an event is a soft delete.** Its row and its code stay.
- **A booking or cancellation and its email request commit together** ([ADR 4](adr/0004-transactional-outbox-for-email.md)).
- **No token is stored in the clear.** Links are stored as hashes, and jobs carry ids only.
- **Responses never include a password or its hash.**
- **Redis is never the only copy** of anything that matters ([ADR 6](adr/0006-keep-working-without-redis.md)).
- **Cached data never includes seat counts** ([ADR 5](adr/0005-cache-events-read-seats-live.md)).

## Boundaries

| Layer      | Does                                                                   | Must not                            |
| ---------- | ---------------------------------------------------------------------- | ----------------------------------- |
| Route      | Connects a URL to middleware and a controller                          | Hold logic                          |
| Controller | Validates with a shared schema, calls one service, replies with `ok()` | Hold business rules or use Prisma   |
| Service    | Holds the business rules, checked with `appAssert`                     | Touch `req` or `res`, or use Prisma |
| Repository | The only layer that uses Prisma; an interface and its implementation   | Hold business rules                 |

- Services receive repositories, the hasher, the mailer, Google verification and the clock from outside. `config/deps.ts` builds the real ones; tests pass fakes.
- No service knows the outbox exists: the repositories write its rows.
- `packages/shared` holds input shape and response types only. Rules that need the database stay in the API.
- In the web app, components call hooks, never Axios. Features import each other only through `index.ts`, and shared folders never import features. ESLint enforces both.

## Cross-cutting concerns

**Sign-in.** Cookie tokens and a session row ([ADR 3](adr/0003-cookie-tokens-with-database-sessions.md)). Route guards in the web app are for navigation; the API's 401 and 403 are the real lock.

**Replies and errors.** Every reply uses one envelope from `utils/api/apiEnvelope.ts`:

```jsonc
{ "status": "success", "data": { }, "meta": { } }
{ "status": "error", "data": null, "errors": [{ "message": "", "field": "", "code": "" }] }
```

The health endpoints are the exception. Express 5 passes errors thrown in async handlers to one `errorHandler`: an `AppError` keeps its status, a Zod error is 400 with one entry per field, unreadable JSON or addresses are 400, and anything else is logged and answered with 500. `middleware/rejectNul.ts` refuses the NUL character before any route runs, because PostgreSQL text cannot hold it.

**Logging.** Errors and job failures go to the console. There is no log service or tracing. `GET /api/health/ready` reports the database, Redis, cache and queue.

**Configuration.** `constants/env.ts` reads the environment once and stops the app if a required variable is missing.

**Admin numbers** are worked out from confirmed bookings on every request, in one snapshot transaction. They are never stored or cached.

**Time and money.** Times are stored in UTC and sent as ISO 8601. Money is a whole number of paise.

**Testing.** Test first, in groups. Rules the database enforces are tested against a real PostgreSQL. Numbers are in the [test report](test-report.md).

## Not planned

The brief does not ask for image uploads or online payments.
