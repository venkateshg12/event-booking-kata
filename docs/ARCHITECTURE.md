# Architecture

How the code is organised, and the rules each layer follows. The frontend's look is in [DESIGN.md](DESIGN.md).

The folder trees below are the **plan**, not what exists today.
Files are created **only when a test needs them**. Items marked **(later)** come after the core features (see [DECISIONS.md](DECISIONS.md), section 7).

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
├── docs/               design notes (auth design in docs/auth/)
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
│   ├── schema.prisma            User, Session, VerificationLink, Event, Booking
│   ├── migrations/
│   └── seed.ts                  creates the admin (`pnpm db:seed`); sample events later
├── src/
│   ├── app.ts                   builds the Express app (tests use this)
│   ├── server.ts                only starts it listening
│   ├── worker.ts                (later) runs the background worker
│   ├── seed/                    seedAdmin.ts: a verified admin, used by prisma/seed.ts
│   │
│   ├── config/                  db.ts (Prisma client), deps.ts (real dependencies)
│   ├── constants/               env.ts, http.ts, appErrorCode.ts, verificationLinkType.ts
│   ├── routes/                  auth.route.ts, event.route.ts, booking.route.ts
│   ├── controllers/             auth, event, booking controllers
│   ├── services/                auth, event, booking services
│   ├── repositories/            user, session, verificationLink, event, booking
│   ├── middleware/              authenticate, requireAdmin, errorHandler, notFound,
│   │                            rateLimiter (later)
│   ├── types/                   auth.types.ts, express.d.ts
│   │
│   ├── utils/
│   │   ├── api/                 apiEnvelope.ts: ok() and fail()
│   │   ├── auth/                password, jwt, cookies, token, google
│   │   ├── date/                durations and a clock tests can control
│   │   ├── email/               mailer interface, console and Gmail API mailers, templates
│   │   ├── errors/              AppError, appAssert
│   │   └── rateLimiter/         (later) Redis store, in-memory fallback, circuit breaker
│   │
│   ├── jobs/                    (later) email users when their event is deleted
│   │   ├── interfaces/          the data each job carries
│   │   ├── queues/              queue definitions
│   │   ├── producers/           add jobs to a queue
│   │   ├── processors/          what a job does
│   │   ├── workers/             pick jobs up and run processors
│   │   ├── redis/               the Redis connection
│   │   └── dashboard/           queue dashboard, admin only
│   │
│   └── generated/prisma/        created by Prisma, never edited, not committed
│
└── test/
    ├── api/                     API tests against the test database
    ├── unit/                    service tests with fakes
    └── fakes/                   in-memory repositories and other fakes
```

### Rules

- **Services depend on interfaces, not implementations.** Repositories, the password hasher, the mailer, Google verification and the clock are passed in. `config/deps.ts` builds the real ones; tests pass fakes.
- **No `catchError` wrapper**: Express 5 passes any error thrown in an async handler to `errorHandler` by itself.
- **One `errorHandler` handles every error**: `AppError` (from `appAssert`) becomes its own status, a Zod error becomes 400 with one entry per field, invalid JSON becomes 400, anything else 500.
- **Every response uses the envelope** from `utils/api/apiEnvelope.ts`:
  ```jsonc
  { "status": "success", "data": { ... }, "meta": { ... } }   // ok(data, meta?)
  { "status": "error", "data": null, "errors": [ ... ] }      // fail(...errors)
  ```
  The one exception is `GET /api/health`, which returns `{ "status": "ok" }`.
- **Same-time requests are settled by the database.** Booking takes seats with one conditional update ("only where seats ≥ n") inside a transaction; cancelling changes the status only where it is still confirmed, and returns seats only if that changed a row. Unique indexes back up the email and event-code checks (409, not 500).
- **Deleting an event is a soft delete** that cancels its confirmed bookings in the same transaction.
- **`constants/env.ts` stops the app at startup** if a required variable is missing.
- **Rate limiter (later):** Redis-backed. If Redis fails, a circuit breaker switches to an in-memory store and retries Redis after a pause.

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

### Data flow

```
page  →  component  →  hook (TanStack Query)  →  api function  →  Axios (lib/http.ts)  →  backend
```

### Folder structure

```
apps/web/
├── index.html
├── vite.config.ts              forwards /api to the backend locally
├── vercel.json                 forwards /api to the backend in production
├── components.json             shadcn/ui configuration
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── router.tsx              all routes and their guards
    │
    ├── api/                    one file per feature: auth, event, booking
    ├── hooks/                  one folder per feature, one hook per action
    │   ├── auth/               useRegister, useLogin, useLogout, useCurrentUser
    │   ├── events/             useEvents, useCreateEvent, useUpdateEvent, useDeleteEvent, useAddSeats
    │   └── bookings/           useBookTickets, useMyBookings, useCancelBooking
    ├── pages/                  Events, MyBookings, NotFound, admin/ (ManageEvents),
    │                           auth/ (Login, Register, Verify, ForgotPassword, ResetPassword)
    ├── components/
    │   ├── admin/              event table, event form, add-seats dialog
    │   ├── user/               event card, filters, booking dialog, booking card
    │   ├── auth/               auth loader, route guards, Google button (later)
    │   ├── common/             loader, empty state, error message, pagination
    │   ├── layout/             user and admin layouts
    │   └── ui/                 shadcn/ui components
    ├── store/                  auth.store.ts: the logged-in user only
    ├── lib/                    http.ts (Axios + refresh-and-retry), queryClient.ts, utils.ts
    ├── types/                  types used only by the frontend
    ├── constants/              fixed values, such as category labels and page size
    └── utils/                  formatting for dates and prices (paise → rupees)
```

### Rules

- **One hook per action.** Components call hooks, never Axios directly.
- **One Axios instance** in `lib/http.ts`. On a 401 it refreshes once and retries; other failing requests wait for that refresh; if it fails, the user is logged out.
- **Zustand holds only the logged-in user.** Server data lives in TanStack Query.
- **Search filters and the page number live in the URL.**
- **Route guards live in `router.tsx`**, not inside each page.

---

## Not planned

The brief does not ask for these, so they are left out:

- Image uploads
- Online payments
- Response caching
