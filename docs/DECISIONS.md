# Design Decisions

This file records the decisions made before writing any code, and the reason for each.
It covers choices in the tech stack and the rules the brief leaves open.

_Last updated: 2026-12-11_

---

## 1. Tech stack

| Area            | Choice                                                                                   | Why                                                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend         | Node.js + TypeScript + Express                                                           | The language I know best. I can explain every layer.                                                                                                                  |
| Database        | PostgreSQL in every environment (dev, test, production), run locally with Docker Compose | Tests run on the same database that is deployed. No SQLite.                                                                                                           |
| Data access     | Prisma, pinned to **7.10.1**                                                             | Typed models and migrations. Pinned because npm's `latest` tag points to an 8.x release candidate, and v8 changes the client API.                                     |
| Frontend        | React + Vite + Tailwind CSS                                                              | Required by the brief. Vite for a fast dev server and build.                                                                                                          |
| Server data     | TanStack Query                                                                           | Caching, refetching and loading/error states for events and bookings.                                                                                                 |
| Client data     | Zustand (logged-in user's details only, never the token)                                 | Small and readable outside React.                                                                                                                                     |
| Search filters  | URL query parameters                                                                     | Filters can be shared, bookmarked and kept on reload, with no extra store.                                                                                            |
| Redux           | **Not used**                                                                             | TanStack Query, Zustand and the URL already cover all state.                                                                                                          |
| Tests           | Vitest everywhere, plus Supertest for the API                                            | One test runner across the repo.                                                                                                                                      |
| Background jobs | Redis + a job queue, **built last**                                                      | Used for one feature only (see section 6).                                                                                                                            |
| Hosting         | Frontend on **Vercel**, API on **Render**, PostgreSQL on **Neon**                        | Vercel rewrites `/api/*` to the Render API, so the browser sees one origin (see section 4). Neon's Postgres major version must match the 18.x used locally and in CI. |

## 2. Repository layout

One git repository, in this folder, managed as a pnpm + Turborepo monorepo:

```
apps/api         Express REST API
apps/web         React SPA
packages/shared  Zod schemas shared by api and web
prompts/         AI chat history, exported exactly as the tool saves it
docs/            Design notes such as this file
README.md
```

- **`packages/shared` holds Zod schemas, not plain TypeScript types.** Types disappear at runtime, while schemas actually validate. Types are inferred from the schemas.
- Only **input shape** checks are shared, for example "tickets is a whole number ≥ 1", "category is one of the allowed values", "price ≥ 0".
- Checks that need the database, such as "enough seats left" or "code not already used", are done **on the server only**. The server is always the final authority.
- Deployment of the monorepo (including building `packages/shared`) is tested **early**, not at the end.

## 3. Backend architecture and testing

Layers: **routes → controllers → services → repositories**.

| Kind of rule                                                                                                                                                            | How it is tested                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Logic rules: ticket count, no booking past events, total price, only the owner can cancel, no cancelling twice                                                          | **Unit tests** on services, using fake in-memory repositories     |
| Rules the database enforces: two people booking the last seats at once, the same booking cancelled twice at once, unique event code (including codes of deleted events) | **API tests** with Supertest against a **separate test database** |

- Time is passed into services through an injectable **clock**, so tests about past and future events never depend on the real date.
- For unique codes, the service checks first so it can return a clear error, and a database unique constraint is the real guarantee.
- API tests share one database, so test files run one at a time (Vitest `fileParallelism: false`) and tables are cleared before each test.

## 4. Authentication

- JWT, stored in an **httpOnly cookie**. JavaScript cannot read it, so an XSS bug cannot steal it.
- The cookie uses **`SameSite=Lax`** to protect against CSRF.
- **The API is served on the same site as the frontend.** The frontend host proxies `/api/*` to the backend (in production through the host's rewrites, locally through the Vite dev server proxy). The browser only ever talks to one origin, so:
  - the `SameSite=Lax` cookie is always sent with API calls;
  - **no CORS configuration** is needed;
  - **no Axios `withCredentials`** is needed, because the browser sends cookies with same-origin requests by default.
- Zustand stores only the user's details (id, name, email, role), never the token.
- An Axios interceptor **logs the user out on any 401** response (for example, an expired token).
- Two endpoints are added that the brief does not list:
  - `POST /api/auth/logout` clears the cookie. JavaScript cannot delete an httpOnly cookie, so only the server can.
  - `GET /api/auth/me` returns the logged-in user. Zustand is empty after a page reload, so the frontend uses this to restore the user.
- API tests use Supertest's `request.agent()` so the cookie set at login is sent with the requests that follow.

## 5. Business rules not settled by the brief

| #   | Question                                              | Decision                                                                                                                                                                                                                                                                                                                                                   |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | How does someone become an admin?                     | Register always creates a normal user and ignores any `role` field in the request. Admin accounts are created by a seed script that reads credentials from environment variables.                                                                                                                                                                          |
| 2   | Can `PUT /api/events/:id` change the seat count?      | **No.** Seats available change in exactly three ways: booking reduces them, cancelling a booking returns that booking's tickets, and `POST /api/events/:id/add-seats` adds a positive whole number.                                                                                                                                                        |
| 3   | Deleting an event that has bookings                   | **Soft delete.** The event is marked cancelled and hidden from lists and search. All of its confirmed bookings become **cancelled**. Users still see those bookings in My Bookings, shown as cancelled. They never just disappear. The deleted event's code stays reserved (see rule 13).                                                                  |
| 4   | Two people booking at the same time                   | One transaction: a conditional update ("decrease seats by n only where seats ≥ n") followed by inserting the booking. If the update changes no row, the booking is rejected and nothing changes. Tested by sending parallel requests for the last seats.                                                                                                   |
| 5   | What "upcoming" means                                 | `GET /api/events` and search return only events that have not started yet, earliest first. The same for admins and users.                                                                                                                                                                                                                                  |
| 6   | Matching rules                                        | Event codes are trimmed and stored in uppercase, so uniqueness ignores case. Name and venue match partial text, ignoring case. Category must be one of a fixed list. Date and price ranges include both ends. Multiple filters must all match.                                                                                                             |
| 7   | Time                                                  | Stored in UTC (`timestamptz`), sent as ISO 8601. The server's clock decides. An event has **started** when its start time ≤ now. Booking and cancelling are allowed only while start time > now. The frontend uses the same check only to disable buttons.                                                                                                 |
| 8   | Creating or updating an event with a date in the past | **Rejected.** Nobody could book such an event.                                                                                                                                                                                                                                                                                                             |
| 9   | Changing an event's code with PUT                     | **Allowed**, as long as no _other_ event, including a deleted one, already uses that code.                                                                                                                                                                                                                                                                 |
| 10  | Can one user book the same event more than once?      | **Yes.** Each booking is stored separately.                                                                                                                                                                                                                                                                                                                |
| 11  | Changing an event's price                             | Existing bookings keep the total price from the time they were made. Only new bookings use the new price.                                                                                                                                                                                                                                                  |
| 12  | The same booking cancelled twice at the same moment   | One transaction, like booking: a conditional update ("mark as cancelled only where status is still confirmed"), and the tickets are returned to the event only if that update changed a row. A second, simultaneous cancel changes nothing and is rejected, so seats come back exactly once. Tested with parallel requests against the real test database. |
| 13  | Codes of deleted events                               | **Stay reserved.** Deleted events are kept for booking history, so a new or updated event cannot reuse their code. Otherwise two stored events could share one code. The database unique constraint covers every event row, deleted or not, and the service's own check includes deleted events too.                                                       |

## 6. Background job (built last)

When an admin deletes (soft-deletes) an event, a background job notifies every user who had a confirmed booking. The admin's request returns immediately and does not wait for the notifications to be sent.

This is built **only after all core features work**.

## 7. Open questions

- How notifications are delivered (email, in-app, or both) — to be decided when the background job is built.
