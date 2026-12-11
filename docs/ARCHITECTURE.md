# Architecture

How the code is organised, and the rules each layer follows.

The folder trees below are the **plan**, not what exists today.
Files and folders are created **only when a test needs them**, never ahead of time.
Anything marked **(optional)** is built only if the core features are finished.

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
├── docs/               design notes
├── prompts/            AI chat history
├── docker-compose.yml  dev and test PostgreSQL
└── README.md
```

---

## Backend (`apps/api`)

### Request flow

```
routes  →  controllers  →  services  →  repositories  →  Prisma / PostgreSQL
```

| Layer          | Responsibility                                                               | Must not                                      |
| -------------- | ---------------------------------------------------------------------------- | --------------------------------------------- |
| **Route**      | Connects a URL and HTTP method to a controller and its middleware.           | Contain logic.                                |
| **Controller** | Validates the request with a shared Zod schema, calls one service, responds. | Contain business rules or use Prisma.         |
| **Service**    | Holds the business rules, checked with `appAssert`.                          | Touch `req` or `res`, or use Prisma directly. |
| **Repository** | The only layer that uses Prisma.                                             | Contain business rules.                       |

### Folder structure

```
apps/api/
├── prisma.config.ts
├── prisma/
│   ├── schema.prisma           User, Event, Booking
│   ├── migrations/
│   └── seed.ts                 creates the admin and sample events
├── src/
│   ├── app.ts                  builds the Express app (tests use this)
│   ├── server.ts               only starts it listening
│   ├── worker.ts               (optional) runs the background worker
│   │
│   ├── config/
│   │   ├── env.ts              reads and checks environment variables
│   │   └── db.ts               the Prisma client
│   │
│   ├── constants/
│   │   ├── http.ts             HTTP status codes
│   │   └── appErrorCode.ts     (optional) error codes for the frontend
│   │
│   ├── routes/
│   │   ├── auth.route.ts
│   │   ├── event.route.ts
│   │   └── booking.route.ts
│   │
│   ├── controllers/
│   │   ├── auth.controller.ts
│   │   ├── event.controller.ts
│   │   └── booking.controller.ts
│   │
│   ├── services/
│   │   ├── auth.service.ts
│   │   ├── event.service.ts
│   │   └── booking.service.ts
│   │
│   ├── repositories/           an interface and its Prisma version
│   │   ├── user.repository.ts
│   │   ├── event.repository.ts
│   │   └── booking.repository.ts
│   │
│   ├── middleware/
│   │   ├── authenticate.ts     checks the JWT cookie
│   │   ├── requireAdmin.ts     blocks non-admins
│   │   ├── errorHandler.ts     turns every error into a response
│   │   ├── notFound.ts         unknown URLs
│   │   └── rateLimiter.ts      (optional) request limits, all in this one file
│   │
│   ├── jobs/                   (optional) the one background job
│   │   ├── redis.ts            the Redis connection
│   │   ├── eventDeleted.queue.ts    the queue, and the function that adds a job
│   │   └── eventDeleted.worker.ts   picks jobs up and notifies the users
│   │
│   ├── utils/
│   │   ├── api/                ok() and fail() responses
│   │   ├── auth/               password hashing, JWT, cookies
│   │   ├── date/               a clock that tests can control
│   │   ├── errors/             AppError and appAssert
│   │   └── email/              (optional) email templates and sending
│   │
│   ├── types/
│   │   └── express.d.ts        adds the user's ID and role to req
│   │
│   └── generated/prisma/       created by Prisma, never edited by hand
│
└── test/
    ├── api/                    API tests against the test database
    ├── unit/                   service tests with fake repositories
    └── fakes/                  in-memory repositories
```

### Rules

- **Services depend on repository interfaces, not on Prisma.** Unit tests pass in a fake repository; API tests use the real one.
- **One `errorHandler` handles every error**, including those from `appAssert` and Zod.
- **No `catchError` wrapper.** Express 5 forwards errors from `async` controllers by itself.
- **Every response has the same shape:**
  ```jsonc
  { "status": "success", "data": { ... } }   // ok(data)
  { "status": "error", "message": "..." }    // fail(message)
  ```
  The one exception is `GET /api/health`, which returns `{ "status": "ok" }`.
- **`env.ts` checks the environment at startup** and stops the app if a required variable is missing.

### Background job (optional)

One feature only: when an admin deletes an event, everyone who booked it is notified.

```
event.service  →  eventDeleted.queue  →  Redis  →  eventDeleted.worker  →  notification
```

The admin's request returns immediately and does not wait for the notifications.
There is no queue dashboard: with a single job it is not needed.

---

## Shared package (`packages/shared`)

```
packages/shared/src/
├── auth.ts         register and login schemas, and the user response type
├── event.ts        create, update, search and add-seats schemas, and the event response type
├── booking.ts      booking schema, and the booking response type
└── index.ts        exports everything
```

- **Input schemas** check only the shape of a request. Rules that need the database stay in the API.
- **Response types** describe what the API sends back, so the API and the frontend use the same definitions instead of writing them twice.
  - They **never** include the password or its hash.
  - Dates are **strings** (ISO 8601), because JSON sends dates as text.

---

## Frontend (`apps/web`)

### Data flow

```
page  →  component  →  hook (TanStack Query)  →  api function  →  Axios  →  backend
```

### Folder structure

```
apps/web/
├── index.html
├── vite.config.ts              forwards /api to the backend locally
├── vercel.json                 forwards /api to the backend in production
├── public/
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── router.tsx              all routes and their guards
    │
    ├── pages/
    │   ├── Events.tsx          upcoming events, search and filters
    │   ├── MyBookings.tsx
    │   ├── auth/               Login, Register
    │   └── admin/              AdminEvents
    │
    ├── components/
    │   ├── ui/                 buttons, inputs, dialogs
    │   ├── common/             loader, empty state, error message
    │   ├── layout/             UserLayout, AdminLayout, RoleGuardLayout
    │   ├── auth/               AuthLoader, ProtectedRoute, PublicRoute
    │   ├── user/
    │   │   ├── events/         EventCard, EventFilters, BookTicketsDialog
    │   │   └── bookings/       BookingCard
    │   └── admin/
    │       └── events/         EventTable, EventFormDialog, AddSeatsDialog
    │
    ├── hooks/
    │   ├── auth/               useRegister, useLogin, useLogout, useCurrentUser
    │   ├── events/             useEvents, useCreateEvent, useUpdateEvent,
    │   │                       useDeleteEvent, useAddSeats
    │   └── bookings/           useBookTickets, useMyBookings, useCancelBooking
    │
    ├── api/
    │   ├── auth.ts
    │   ├── event.ts
    │   └── booking.ts
    │
    ├── store/
    │   └── auth.store.ts       the logged-in user
    │
    ├── lib/
    │   ├── http.ts             the single Axios instance
    │   ├── queryClient.ts      TanStack Query setup
    │   └── utils.ts            small helpers, including date and price formatting
    │
    ├── types/                  types used only by the frontend (API types come from shared)
    ├── constants/              fixed values, such as category labels
    └── assets/                 images and icons
```

### Rules

- **One hook per action.** Components call hooks, never Axios directly.
- **One Axios instance** in `lib/http.ts`, used by every function in `api/`. It logs the user out on a 401.
- **Zustand holds only the logged-in user.** Server data lives in TanStack Query.
- **Search filters live in the URL**, so they survive a reload and can be shared.
- **Route guards live in `router.tsx`**, not inside each page.
- **Helpers live only in `lib/`.** There is no separate `utils/` folder.

---

## Not planned

The brief does not ask for these, so they are left out:

- Refresh tokens and stored sessions
- Social login, email verification and password reset
- Image uploads
- Online payments
- Response caching
- A dashboard for the background job queue
