# Design Decisions

The decisions made for this project, and the reason for each.
Where the brief is silent, this file is the rule. The authentication design is in [backend/authentication.md](backend/authentication.md).

_Last updated: 2026-12-11_

---

## 1. Tech stack

| Area            | Choice                                                                    | Why                                                                                                                 |
| --------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Backend         | Node.js + TypeScript + Express 5                                          | The language I know best. I can explain every layer.                                                                |
| Database        | PostgreSQL 18 everywhere (dev, test, production), locally through Docker  | Tests run on the same database that is deployed. No SQLite.                                                         |
| Data access     | Prisma, pinned to **7.10.1**                                              | Typed models and migrations. npm's `latest` tag is an 8.x release candidate with a different client API.            |
| Validation      | Zod 4 schemas in `packages/shared`                                        | Written once, used by the API and the web app.                                                                      |
| Auth            | JWT access + refresh tokens in httpOnly cookies, sessions in the database | See section 4.                                                                                                      |
| Frontend        | React + Vite + Tailwind CSS + **shadcn/ui**                               | Required by the brief, plus accessible ready-made components.                                                       |
| Server data     | TanStack Query                                                            | Caching, refetching, loading and error states.                                                                      |
| Client data     | Zustand, holding only the logged-in user                                  | Small and readable outside React. Never holds a token.                                                              |
| Search filters  | URL query parameters                                                      | Survive a reload and can be shared.                                                                                 |
| Redux           | **Not used**                                                              | TanStack Query, Zustand and the URL already cover all state.                                                        |
| Tests           | Vitest everywhere, Supertest for the API                                  | One test runner across the repo.                                                                                    |
| Background jobs | A transactional outbox in PostgreSQL, then BullMQ queues in Redis         | Every email sent outside the request and retried (booking ones never lost), a nightly cleanup. See §5 "Emails".     |
| Rate limiting   | Redis, with an in-memory fallback and a circuit breaker                   | Protects login, sign-up, emails, tokens and booking. Keeps working if Redis goes down. See §5 "Rate limits".        |
| Caching         | Redis (its own instance), behind a circuit breaker                        | The public list, search and event page. Seats are never cached. Off without `REDIS_CACHE_URL`. See §5 "Caching".    |
| Hosting         | Frontend on **Vercel**, API on **Render**, PostgreSQL on **Neon**         | Vercel rewrites `/api/*` to the API, so the browser sees one origin. Neon's Postgres major version must match 18.x. |

## 2. Repository layout

One pnpm + Turborepo monorepo: `apps/api`, `apps/web`, `packages/shared`. See [architecture.md](architecture.md).

- `packages/shared` is compiled to `dist/` with `tsc`, because the API runs on plain Node.
- It holds Zod **input** schemas and the **response** types. Response types never include a password or its hash, and dates are ISO strings.
- Only input **shape** is checked there. Rules that need the database stay in the API.

## 3. Testing

TDD in groups: **one red commit with a group's tests, then one green commit with the code.** Refactor only when it is really needed.

| Kind of rule                                                                                          | How it is tested                                                    |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Logic rules (ticket count, past events, total price, ownership, cancelling twice, token rotation)     | **Unit tests** on services, with fake repositories and a fake clock |
| Rules the database enforces (two people booking at once, cancelling twice at once, unique event code) | **API tests** with Supertest against a **separate test database**   |

- Services receive repositories, the password hasher, the mailer, Google verification and the clock from outside, so tests pass in fakes.
- API tests share one database, so test files run one at a time and tables are cleared before each test.

## 4. Authentication

Full design, flows and code: [backend/authentication.md](backend/authentication.md).

- **Two tokens, both in httpOnly cookies:** an access token (15 minutes) sent with every request, and a refresh token (30 days) sent **only** to `/api/auth/refresh`.
- **Every login creates a session row** in the database. Every protected request checks the session still exists. **Logout deletes it.**
- Event list, search and event details are public (E12); every other route except register, login, verify, forgot/reset, Google, refresh and health needs a login.
- **The refresh token is rotated on every refresh.** Each one works once. Reusing an old one deletes the session, except within a 10-second grace period for two tabs refreshing together.
- Cookies use `SameSite=Lax`, and `Secure` in production. The frontend proxies `/api/*` (Vite locally, Vercel in production), so there is **no CORS** and **no Axios `withCredentials`**.
- **The web app's start-up check is `GET /api/auth/session`, which never fails for a guest.** It replies 200 with the user, or with `user: null`. It replies 401 only when the access token has expired and its session is still live, so the app refreshes. A cookie that can never work again also gets `user: null`. So a guest's visit makes no failing request. The check **never sends a cookie**: a browser can't clear one only if it is still the old one, so a slow reply could wipe the cookies of a sign-in that had just finished. A dead cookie stays until the next sign-in, a logout or 30 days, and every endpoint rejects it. **Activation waits for the check** (at most 5 seconds, and goes ahead if it fails), so the check's refresh can't put an older account's cookies over the new ones. `/me` is unchanged: 401 without a login.
- **On a 401, the frontend refreshes once and retries the request.** Requests that fail meanwhile wait for the same refresh. If the refresh fails, the user is logged out.
- A wrong email and a wrong password give the **same** message: `"Invalid email or password"`, and take the **same time**: an unknown email, or an account made with Google (no password), is still compared once, against a stand-in hash made by the same hasher at the same bcrypt cost. Otherwise the reply time would tell which emails have accounts.
- **Register** creates a normal user, does **not** log in, and emails an activation link. The frontend shows "Check your email"; the user logs in after activating. Any `role` sent by the client is ignored. Admins come from the seed script.
- Passwords are hashed with **bcrypt**.
- Later, after the core features: **forgot / reset password** and **Google sign-in / sign-up**.

### Register input

| Field             | Rule                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------ |
| `name`            | Trimmed, 1 to 100 characters                                                         |
| `email`           | Trimmed, stored lowercase, valid email, at most 255 characters                       |
| `password`        | 8 characters or more, at most 72 **bytes** (bcrypt ignores the rest). Never trimmed. |
| `confirmPassword` | Must match `password`                                                                |
| Duplicate email   | 409 `"Email is already registered"`                                                  |

## 5. Responses

Every response uses one envelope, built with `ok()` and `fail()`:

```jsonc
{ "status": "success", "data": { ... }, "meta": { ... } }                    // ok(data, meta?)
{ "status": "error", "data": null, "errors": [{ "message": "...", "code": "...", "field": "..." }] }   // fail(...errors)
```

- `meta` carries pagination. `errors` lists every problem; Zod errors include the `field`.
- Every message is written for people (the brief asks for clear errors): the shared schemas set their own messages, and a test fails if any is Zod's default wording. A bad `Idempotency-Key` header is reported with `field: "Idempotency-Key"`.
- A body over 100 kB is **413** "The request is too large", not a 500.
- **Security headers on every reply**, errors included (helmet, mounted first). The API only sends JSON, so: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, HSTS for a year with subdomains (no `preload`: hard to undo on a domain that isn't ours), and same-origin opener and resource policies. No `X-Powered-By`. The web app's headers are set by its host, at deploy.
- **Dependencies:** CI's `audit` job fails on any high or critical advisory. A fix that a dependency hasn't shipped yet goes in `overrides` in `pnpm-workspace.yaml`, with a note saying when to remove it.
- The one exception is `GET /api/health`, which returns `{ "status": "ok" }`.

### Rate limits

Every limit is in one table, `apps/api/src/utils/rateLimiter/policies.ts`; the reasons are in [backend/rate-limiting](backend/rate-limiting.md).

| Policy            | Routes                             | Key        | Limit       |
| ----------------- | ---------------------------------- | ---------- | ----------- |
| `api`             | every `/api` route except health   | IP         | 300 / min   |
| `login`           | login                              | IP + email | 5 / 15 min  |
| `login-ip`        | login                              | IP         | 30 / 15 min |
| `register`        | register                           | IP         | 5 / hour    |
| `email-send`      | forgot password, resend activation | email      | 3 / hour    |
| `email-send-ip`   | the same two                       | IP         | 10 / hour   |
| `token`           | activation and reset links         | IP         | 10 / 15 min |
| `google`          | Google sign-in                     | IP         | 20 / 15 min |
| `refresh`         | refresh                            | IP         | 60 / min    |
| `booking`         | book, cancel                       | user       | 20 / min    |
| `admin-write`     | create, edit, delete, add seats    | user       | 60 / min    |
| `password-change` | change password                    | user       | 5 / 15 min  |

- **Algorithm: sliding window counter.** Two numbers per key, never lets through twice the limit at a window edge (a fixed window does), and "5 per 15 minutes" is easy to say to a user (a token bucket is not). Rejected requests are not counted, so a blocked client is let in again on time.
- A limit reached is **429** with `Retry-After` and `code: "RATE_LIMITED"`, "Too many attempts. Try again in 12 minutes." Every reply carries `RateLimit-Limit`, `RateLimit-Remaining` and `RateLimit-Reset`.
- A good login clears its `login` count. The email limits answer with the route's usual reply instead of 429, so they never tell whether an account exists. Email keys are hashed. Limits run before validation, so bad input counts too.
- The client's IP comes from `trust proxy` set to the number of proxies in front (`TRUST_PROXY`), never `true`; IPv6 counts per `/64`.
- No account lockout: it would let anyone lock a real user out.

### Caching

The reasons are in [backend/caching](backend/caching.md).

| Read                            | Cached | TTL          |
| ------------------------------- | ------ | ------------ |
| `GET /api/events` and `/search` | Yes    | 60 s ± 10 %  |
| `GET /api/events/:id`           | Yes    | 5 min ± 10 % |
| Seat counts                     | Never  | read live    |
| My bookings, the session check  | No     |              |

- **Cache the event, read the seats live.** The cached entries hold everything but `seatsAvailable`; every reply adds the seats from one query by primary key. Booking, cancelling and add-seats change only seats, so they never invalidate, and the cache stays warm in a rush of bookings.
- **One versioned namespace.** Keys are `cache:v1:events:{version}:…`; create, update and delete run one `INCR` on the version after the database change. A sort other than `date` is part of the key (E14). Old keys are never read again and expire by themselves. No `KEYS` or `SCAN`, and a slow request can't write old data back where it is read.
- **A deleted event never shows:** the live seat read only finds events that are not deleted, so one deleted behind the cache (its bump lost to a Redis outage) is left out of the list and its page is 404.
- **Admins don't read through the cache.** `/api/admin/*` shows sales, which change on every booking, so it reads the database every time (E15).
- **Redis down, slow (100 ms) or behind an open breaker is a miss**, never an error; while the client is still connecting it is a miss too, and not a breaker failure. "Not found" is never cached. Many misses on one key run one query (per process).
- **No HTTP caching** (`Cache-Control`, `ETag`) on these replies: a browser or Vercel would keep seat counts the server can't take back.

### Emails (background jobs)

The design is in [backend/background-jobs](backend/background-jobs.md).

- **Transactional outbox.** Booking, cancelling and deleting an event that had bookings write an outbox row (`{ bookingId }` or `{ eventId }`, ids only) in the same transaction as the change. If the change commits, the email request exists; if it rolls back, so does the request.
- **The relay** leases ready rows with one `UPDATE … SKIP LOCKED` (so two relays never take one row, and no transaction stays open), adds each to BullMQ with the row id as job id (a repeat is ignored), then marks it dispatched. If Redis is down, rows wait: 1 s, 2 s, 4 s … up to 5 minutes between attempts, `FAILED` and logged after 20.
- **Polling that lets the database sleep.** A write in the same process wakes the relay at once. While rows come it polls every second; with nothing waiting it sleeps until the next retry is due, at most 10 minutes, so a free Neon database can scale to zero (it does after 5 minutes without a query).
- **Three queues:** `notifications` decides who to email (5 at a time, 5 attempts), `email` delivers one email (2 at a time, at most 2 a second, 6 attempts), `maintenance` runs the cleanup (1 at a time, 3 attempts). Deleting an event emails each person it cancelled once, listing all their bookings.
- **At-least-once delivery.** `SentEmail` records each sent job id, checked before and written after sending; only a crash between Gmail's answer and that write can send one twice. Gmail 429 and 5xx are retried; other 4xx, a missing booking and a malformed payload fail at once.
- **Without Redis** the jobs run in the API process at once, and the relay retries a row whose email failed. `START_WORKER_IN_API=false` moves the relay and workers to `pnpm worker`.
- Typed text (event names, venues, names) is HTML-escaped in emails, and no line break can reach an email header. Dates are in India time, marked IST.
- **Activation and reset emails** go straight to the `email` queue, not through the outbox: the user can always ask again. The job holds only `{ userId }`; the worker makes the link (replacing the old one) and sends it, so no token reaches Redis or the dashboard. Without Redis the job runs in the background, so the reply never waits for Gmail: a slower forgot-password reply would tell that the account exists.
- **Nightly cleanup** at 03:00 UTC (a BullMQ job scheduler, set up once however many processes start), and once at startup, because a free host can be asleep at 03:00. It deletes expired sessions and links, and sent or failed outbox rows and sent-email keys older than 7 days. It never deletes a pending outbox row.
- **The job dashboard** (Bull Board, `/api/admin/queues`) is for admins only. Its page gets its own CSP (its own scripts, CSS, fonts and images; inline styles; no Google Fonts; never framed); every other reply keeps `default-src 'none'`. A guard lets through reads and retrying failed jobs only: adding, editing, cleaning, emptying, pausing and obliterating get 403. Without Redis it answers 503.
- **Readiness:** `/api/health/ready` reports the database, the rate-limit Redis, the cache and the queue as up, down or off, each within 1 s. Only the database being down gives 503; the others have a fallback, so they make it "degraded" (200).
- **Graceful shutdown:** stop taking requests, stop the relay, let running jobs finish, close Redis, then the database; at most 10 s. While Redis is down, the workers close without waiting: a running job can't be marked finished then, so it runs again later.

### Paths

The two paths the brief names are the real ones: **`POST /api/events/:id/book`** with `{ "tickets": n }` (the event comes from the URL; an `eventId` in the body is ignored) and **`GET /api/bookings/me`** (with `?tab=` and `?page=`). Cancelling is `POST /api/bookings/:id/cancel`. The first paths, `POST /api/bookings` and `GET /api/bookings`, were removed rather than kept as aliases: two paths for one action would need two sets of tests and two rate-limit rules.

## 6. Business rules

### Profile

| #   | Rule                                                                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U1  | **Profile:** a user can change their name and, if the account has a password, change it by giving the current one. Changing the password logs out every other device but keeps this one. Email and role can't be changed. `PublicUser` has `hasPassword`. |

A changed password also removes the unused reset links, so an old email can't undo it. Other devices are out at once, not after 15 minutes: every request checks that its session exists. The change is limited to 5 tries per 15 minutes per user, because a stolen session could otherwise guess the current password; a success clears the count.

### Events

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | **Event code:** 3 to 20 characters, only letters, numbers and hyphens. Trimmed and stored uppercase, so uniqueness ignores case.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| E2  | **Codes are unique across all events, including deleted ones.** Creating or updating with a used code returns a clear error. The database unique constraint covers every row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| E3  | **Name and venue:** 1 to 100 characters each. **Category:** one of a fixed list (concert, conference, sports, theatre).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| E4  | **Price** is stored in **paise** as a whole number. **Free events (price 0) are allowed.** The highest price is **₹30,00,000** (300,000,000 paise), so 7 tickets at that price still fit the database's whole number. A booking whose total would not fit (only possible for a row older than the limit) is refused with 409, not a 500.                                                                                                                                                                                                                                                                                                                                                         |
| E5  | **A new event needs from 1 to 1,000,000 seats**, and a start time in the future. Add-seats takes 1 to 1,000,000 at once, and an event can never have more than 1,000,000 in all (409).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| E6  | **PUT cannot change seats.** Seats available change only by booking (down), cancelling (back up) and `add-seats` (a positive whole number).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| E7  | **An event that has already started cannot be edited, deleted or given more seats.** The write itself checks "not deleted and not started" again, so an event that starts, or is deleted, between the check and the write is never changed (409 started, 404 deleted).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| E8  | **Deleting is a soft delete.** The event is hidden from lists and search, its confirmed bookings become cancelled, and users still see them as cancelled.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| E9  | **Lists show only upcoming events**, earliest first unless another order is asked (E14), **12 per page**. The same for admins and users.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| E10 | **Search:** name and venue match partial text ignoring case; category is exact; date and price ranges include both ends; all given filters must match.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| E11 | Changing the price never changes existing bookings; each keeps its own total.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| E12 | **Anyone can browse.** Listing and searching events (upcoming only, E9) and opening one event (`GET /api/events/:id`) need no login. One event is returned whether it is upcoming or has started, so old shared links and the event links in My Bookings keep working; a started event is shown as started, with booking turned off. A deleted or unknown event is 404. Booking, My Bookings and cancelling need a login; creating, editing, deleting and adding seats need an admin. Every public reply has only the `PublicEvent` fields and never includes a deleted event.                                                                                                                   |
| E14 | **Sorting:** list and search take `sort` = `date` (default, soonest first), `price-asc`, `price-desc` or `name` (A→Z, ignoring case). Ties are broken by start time, then id. Anything else is 400. **How name ignores case:** the database image compares plain text byte by byte ("gala" would come after "Zoo"), so `Event.name` is `citext` with the ICU root collation `und-x-icu`, which also puts accented names in their place. The extension and the collation are written by hand in the migration; Prisma's schema has neither, so it proposes no change to them.                                                                                                                     |
| E15 | **Admin stats** come from bookings, never a stored counter: total seats = seats available + tickets in confirmed bookings; sold = confirmed tickets; revenue = sum of confirmed bookings' totals. Admin-only routes live under `/api/admin`, and the whole router asks for an admin. Seats and sales are read in one `REPEATABLE READ` transaction, so a booking between the two reads is never counted twice or missed. **Average fill** is the average of each upcoming event's sold ÷ total (0 when there are no events, or for an event with no seats), not all tickets over all seats. The web rounds a row's percentage down, so 199 of 200 is not "100%", and the average to the nearest. |
| E16 | **Selling fast:** an event is "selling fast" when at least 70% of its total seats (E15) are in confirmed bookings and some are left. The 70% is one constant, `SELLING_FAST_SHARE`, in `packages/shared`. The API sends only `sellingFast: true/false`, never sales numbers.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| E17 | **Description:** an event may have a description of up to 2000 characters (trimmed; empty means none). It is plain text, shown on the event page, and not searched. An update that leaves the field out keeps the old one; `""` or `null` clears it.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| E18 | **Admins can list past events** (`when=past` on `/api/admin/events` and `/api/admin/stats`), latest first. They still can't change them (E7). The public list stays upcoming only (E9). The stats reply keeps its shape, so for the past `upcomingEvents` is the number of past events.                                                                                                                                                                                                                                                                                                                                                                                                          |

### Bookings

| #   | Rule                                                                                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | **Tickets per booking:** a whole number from 1 to **7**, and never more than the seats left. Invalid requests are rejected and seats do not change.                                                      |
| B2  | **No per-user limit.** The same user can book the same event again as many times as they want; each booking is separate.                                                                                 |
| B3  | **Admins can book tickets too.**                                                                                                                                                                         |
| B4  | **Events that have started cannot be booked.**                                                                                                                                                           |
| B5  | **Two people booking at once:** one transaction that inserts the booking, then takes the seats with a conditional update ("decrease seats by n only where seats ≥ n"); no row changed rolls it all back. |
| B6  | **Booking record:** user, event, tickets, total price (price at booking time × tickets, in paise), booked-at time, status (confirmed or cancelled).                                                      |
| B7  | **Cancelling:** only before the event starts. Someone else's booking returns **403**. A booking cannot be cancelled twice.                                                                               |
| B8  | **Cancelling twice at once:** one transaction; mark cancelled only where the status is still confirmed, and return the tickets only if that changed a row.                                               |
| B9  | **My Bookings** has tabs: **All, Upcoming, Past, Cancelled**, newest first.                                                                                                                              |
| B10 | **My Bookings is paged:** 10 bookings a page, newest first, with the same `meta` as events.                                                                                                              |
| B11 | **Idempotency-Key (optional header on booking).** See below.                                                                                                                                             |
| B12 | **The database keeps the rules too:** CHECK constraints for seats (0 to 1,000,000), price (0 or more), tickets (1 or more) and total (0 or more).                                                        |

#### B11: Idempotency-Key

A double click, or a retry after the reply was lost, must not book twice. The client may send `Idempotency-Key` (1 to 255 visible ASCII characters, no spaces; otherwise 400). Without it, every request books, exactly as the brief describes.

- The key is stored on the booking, unique per user (`@@unique([userId, idempotencyKey])`; Postgres lets many rows have no key).
- A repeat with the same key, event and ticket count returns the **first booking with 200** (the first request got 201). Nothing is taken again.
- The same key for **another event or ticket count is 422** `IdempotencyKeyReused`: returning the old booking would hide a client bug.
- A refused booking (409, 404) rolls back, so it does not use the key up; the retry can still book.
- **The database decides, not a lookup.** The booking row is inserted first in the transaction, so a second request with the same key waits on the unique index and then fails; the service then returns the existing booking. A test sends five at once against the real database, and another makes the lookup always miss.
- Keys never expire. A separate table with a time limit would need a cleanup job for no gain here.
- The web app keeps the key in the booking dialog: the same key after a failure (the request may have booked), a new one after a success or when the ticket count changes.

### Web app

| #   | Rule                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI1 | **Add to calendar:** events have no end time, so calendar entries last **2 hours** from the start. The length is one constant, `CALENDAR_DURATION_MINUTES`, so a real end time can replace it later.                                                                                                                         |
| UI2 | **Book is turned off, not removed,** when an event is sold out or has started. The button shows the reason ("Sold out", "Started") and its name is "Book Hamlet, Sold out"; the seats badge is not shown then, so the reason appears once. A click is ignored while a booking is on its way, even before the button redraws. |
| UI3 | **"Started" follows the clock.** A page left open changes when the event starts: Book shows "Started", the open booking dialog says so, and My bookings shows "Ended" without Cancel (it moves to Past on the next load). No request is made for this; the server still decides what can be booked or cancelled.             |
| UI4 | **A user who is not an admin sees "Admins only" at `/admin/events`**, with a link to the events, instead of being moved there without a word. A guest is sent to login first. The API's 403 is the real lock.                                                                                                                |
| UI5 | **Light by default, Dark and System on request.** The button is in the top bar for everyone, so a guest can choose too. The choice stays in this browser.                                                                                                                                                                    |

### Time

All times are stored in UTC (`timestamptz`) and sent as ISO 8601. The server's clock decides. An event has **started** when its start time ≤ now.

## 7. Build order

1. Register
2. Login with sessions, `/me`, refresh, logout
3. Events
4. Bookings
5. Frontend

Forgot / reset password and Google sign-in were built before events. The background job and the rate limiter come after the frontend.
