# Architecture

How the code is organised, and the rules each layer follows.
Files and folders are created **only when a test needs them**, never ahead of time.

_Last updated: 2026-12-11_

---

## Backend (`apps/api`)

### Request flow

```
routes  →  controllers  →  services  →  repositories  →  Prisma / PostgreSQL
```

| Layer          | Responsibility                                                                                                                                    | Must not                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **Route**      | Connects a URL and HTTP method to a controller (and any middleware such as auth).                                                                 | Contain logic.                                |
| **Controller** | An `async` function. Validates the request with a Zod schema from `@event-booking/shared`, calls one service, and sends the response with `ok()`. | Contain business rules or use Prisma.         |
| **Service**    | Holds the business rules. Checks them with `appAssert(condition, status, message)`.                                                               | Touch `req` or `res`, or use Prisma directly. |
| **Repository** | The **only** layer that uses Prisma.                                                                                                              | Contain business rules.                       |

### Rules

- **Services depend on repository interfaces, not on Prisma.** A service receives its repository as an interface, so unit tests pass in a fake in-memory repository and API tests use the real Prisma one.
- **One `errorHandler` middleware handles every error.** Errors thrown anywhere (including by `appAssert` or by Zod validation) end up there and are turned into a response with `fail()`.
- **No `catchError` wrapper.** Express 5 forwards a rejected promise from an `async` controller to `errorHandler` by itself.
- **Every response has the same shape**, built with `ok()` for success and `fail()` for errors:
  ```jsonc
  { "status": "success", "data": { ... } }   // ok(data)
  { "status": "error", "message": "..." }    // fail(message)
  ```
  The one exception is `GET /api/health`, which stays `{ "status": "ok" }`.
- **`appAssert(condition, status, message)`** throws an error carrying the HTTP status code when `condition` is false. Services use it for every business rule; `errorHandler` turns it into the response.
- **`env.ts` validates the environment at startup.** If any required variable is missing or invalid, the app stops immediately with a clear message, instead of failing later at runtime.

### Folders (`apps/api/src`)

| Folder          | Contains                                                           |
| --------------- | ------------------------------------------------------------------ |
| `routes/`       | Route definitions, one file per resource (auth, events, bookings). |
| `controllers/`  | Controllers, one file per resource.                                |
| `services/`     | Business rules, one file per resource.                             |
| `repositories/` | Repository interfaces and their Prisma implementations.            |
| `middleware/`   | `errorHandler`, authentication and role checks.                    |
| `utils/`        | Small helpers: `appAssert`, `ok()` / `fail()`.                     |
| `constants/`    | Shared constant values, such as HTTP status codes.                 |
| `config/`       | `env.ts` and other configuration.                                  |

`app.ts` builds the Express app (used directly by tests); `server.ts` only starts it listening.

---

## Frontend (`apps/web`, built later)

### Folders (`apps/web/src`)

| Folder        | Contains                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `pages/`      | One component per screen (events, login, register, my bookings, admin).                            |
| `components/` | Reusable UI pieces.                                                                                |
| `api/`        | Functions that call the backend endpoints.                                                         |
| `hooks/`      | One hook per action, using TanStack Query (for example `useLogin`, `useEvents`, `useBookTickets`). |
| `store/`      | Zustand store, holding **only** the logged-in user's details.                                      |
| `lib/`        | Shared setup, including the single Axios instance in `lib/http.ts`.                                |

### Rules

- **One hook per action**, built on TanStack Query. Components call hooks, never Axios directly.
- **One Axios instance** in `lib/http.ts`, used by every function in `api/`.
- **Zustand only for the logged-in user.** Server data lives in TanStack Query; search filters live in the URL (see `DECISIONS.md`).
