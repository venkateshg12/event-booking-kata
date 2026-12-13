# Progress Tracker

Where the project stands. Rules live in [decisions.md](decisions.md), structure in [architecture.md](architecture.md), the frontend plan in [frontend/](frontend/architecture.md), the auth design in [backend/authentication.md](backend/authentication.md), the frontend's look in [design.md](design.md).

_Last updated: 2026-12-13._

---

## How we work

- TDD in groups: **one red commit** with a group's tests, then **one green commit** with the code. Refactor only when really needed.
- I make every design decision. Claude proposes, challenges, and writes code only after approval. I made the commits until the last features, where I let Claude commit.
- Commit messages: a short subject, one line on how AI helped, then `Co-authored-by: Claude <claude@users.noreply.github.com>`.

## Build order

| #   | Step                                          | Status                   |
| --- | --------------------------------------------- | ------------------------ |
| 0   | Monorepo, Docker Postgres, lint, CI, health   | ✅ Done                  |
| 1   | Register                                      | ✅ Done                  |
| 2   | Login with sessions, `/me`, refresh, logout   | ✅ Done                  |
| 3   | Events (rules E1–E12)                         | ✅ Done                  |
| 4   | Bookings (rules B1–B9)                        | ✅ Done                  |
| 5   | Frontend (React, Vite, Tailwind, shadcn/ui)   | 🔄 W0–W8, B1–B2, P1 done |
| 6   | Forgot / reset password                       | ✅ Done (API and pages)  |
| 7   | Google sign-in                                | ✅ Done (API and button) |
| 8   | Background jobs (outbox, email queues)        | ✅ Done (audit group 3)  |
| 9   | Rate limiter (Redis + fallback + breaker)     | ✅ Done (audit group 2)  |
| 10  | Deploy (Vercel, Render, Neon), README, report | ⬜ Last                  |

Steps 6 and 7 were moved ahead of events, together with email activation, so the auth files were finished before event code was added.

## Done so far

**Setup**

- pnpm 11 + Turborepo monorepo: `apps/api`, `apps/web`, `packages/shared`.
- Docker Compose: Postgres 18.7, dev on port **5440**, test on **5441** (in memory); Redis 8.12: `redis` on **6390** (rate limits, later queues; kept on disk), `redis-cache` on **6392** (the cache), `redis-test` on **6391** (in memory).
- ESLint + Prettier; `prompts/` is excluded from both.
- GitHub Actions: install, lint, format check, typecheck, migrate the test DB, test, build; a separate `audit` job (`pnpm audit --audit-level=high`). The `ci` and `e2e` jobs each run a Postgres and a Redis test service.
- `GET /api/health` → `{ "status": "ok" }`.

**Web app (`apps/web`)** — plan in [frontend/](frontend/architecture.md)

- W0: Vite 8, React 19, Tailwind 4, shadcn/ui (Radix, Nova preset, Inter font, DESIGN §2 colours), Vitest + jsdom + MSW 3, `/api` proxy, ESLint React rules and the feature import rules.
- W1: `lib/http.ts` (one Axios instance; a 401 refreshes once and retries; requests that fail together share one refresh; a failed refresh calls `onSessionExpired`), `lib/apiError.ts`, `lib/queryClient.ts`, the auth store (`user`, `status`), `loadSession` / `clearSession` (store + query cache), `safeRedirect`, and the DESIGN §3 formatters for prices, dates and seats.
- W2: React Router 8 routes (`app/router/routes.tsx`) with layout-route guards `RequireAuth`, `RequireAdmin`, `GuestOnly`; the top bar for guests, users and admins (account menu with log out, phone menu, skip link, focus moves to the new page's heading); splash only on guarded pages while the session loads; 404 and crash pages; admin pages load lazily. The events, bookings and admin pages are placeholders until W4–W7.
- W3: the auth pages (DESIGN §5.1–5.5) with React Hook Form + the shared Zod schemas: errors under each field after it is left or the form is sent, in plain words; register's 409 under Email; login's one "Invalid email or password" line and the "Activate your account" popup for `EMAIL_NOT_VERIFIED`; back to the page the user came from (`safeRedirect`); the activation link sent once even under StrictMode, then a toast; the same "Check your email" popup for every forgot-password email; the reset page checks Confirm in the browser and sends only `password`; show/hide password; the Google button only when `VITE_GOOGLE_CLIENT_ID` is set. `AlertPopup` + `usePopup` (design.md §6) and sonner toasts. Focus no longer moves on the first load under StrictMode.
- W4: the events page (DESIGN §5.6): name, venue, category chips, dates and prices (typed in rupees, sent as paise); every filter and the page live in the URL, so a shared link shows the same results, and a value that makes no sense is ignored; typed fields wait 300 ms and replace the history entry, chips and dates add one; any filter change goes back to page 1; no filters → `GET /api/events`, any filter → `/search`; the next page is fetched ahead of time, and a page past the end shows the last one; the four states (skeleton cards, two empty texts, error with Try again, data), "Clear filters" only when a filter is set; cards with the date tile, seat badge ("Only 6 left", "Sold out" instead of Book) and a Book button that sends a guest to log in and back to the event. On phones the dates and prices fold into "More filters". Book on a card goes to `/events/:id?book=1` until the dialog exists (W5).
- W5: the event page `/events/:id` (public): name, full date, venue, price, seats, a back link that returns to the list with its filters, a booking panel (a bar at the bottom on phones), skeletons, "Event not found" for a deleted or wrong link, a started or sold-out event with no Book button; it draws at once from the list's copy and then loads the real one. The booking dialog (stepper 1 to the smaller of 7 and the seats left, with the reason at the limit; price summary; "Book for free"; cannot be closed while sending) opens from a card or the event page, and `?book=1` opens it once for a logged-in user and is then removed from the URL; it reloads the event when it opens. Booking success shows "Booking confirmed" and reloads the event, the lists and My bookings; a 409 shows "Could not book" and reloads the event. Query keys moved to `lib/queryKeys/`, so events and bookings never import each other.
- W6: My bookings `/bookings` (logged in): tabs All / Upcoming / Past / Cancelled that live in the URL (`?tab=past`; All is left out, an unknown tab is All, each switch is one history entry), newest booking first, one card per booking (date tile, event link, full date, venue, "2 tickets · ₹1,000 · booked 11 Dec"). Badges: Confirmed, "Cancelled on 12 Dec", Ended (a confirmed booking of an event that started). Cancel shows only on confirmed bookings of events that have not started; it opens a warning popup ("Cancel this booking?", "Yes, cancel it"), closing it does nothing. After a cancel the card turns Cancelled at once (the server's booking is written into the cached tabs), a toast says "Booking cancelled", and the bookings, the event lists and that event's page reload; a 409 or 404 shows "Could not cancel" and reloads the bookings. Empty text per tab (with "Browse events" on All), skeleton, error with Try again. The booking tile has no category colour, because bookings may not import the events feature.
- W7: Manage events `/admin/events` (admins only, loaded lazily): a table with code (mono), name, category, start, price and seats (amber at 10 or fewer, red at 0), compact cards on phones, and a ⋯ menu with Edit, Add seats and Delete. The filters, the 300 ms typing wait and the page live in the URL exactly like the events page (the filter code now sits in shared folders: `hooks/useEventFilters`, `components/filters`, `utils/events`). The four states: skeleton, "No events yet" (no button, New event is in the header), "No events match your filters", error with Try again. New and Edit event dialog: code shown in capitals as typed, price typed in rupees and sent as paise, start time in local time and sent as ISO and must be in the future, Seats only when creating, every problem shown at once under its field; a used code (409) shows under Code, a started or deleted event (409, 404) shows the "Could not save" popup and reloads the table. Add seats shows "Now 48, after: 73". Delete asks with a warning popup first ("Could not delete" if it is refused). Toasts: "Event saved", "Seats added", "Event deleted"; every change reloads the lists, that event's page, bookings and the admin tables as data-layer §4 says.
- P1: Playwright (`apps/web/e2e/`, Chromium, one worker) against the real API and the built web app (`vite preview`) on the test database only. `playwright.config.ts` starts both servers; each spec file re-seeds first (`apps/api/test/e2e/`: `e2e:seed`, `e2e:server`; emails are written to files, so the activation link is read from a file). The seed guard accepts only `localhost:5441/event_booking_test` and refuses everything else without printing the URL. 24 tests: browse and search, Book as a guest then login and back to the event with the dialog open, register / activate / login, book and cancel with the seat counts checked, admin create / edit / add seats / delete, and axe (WCAG 2.0/2.1 A and AA) on the main pages at 1280 and 375 px. The browser found four real bugs, fixed as separate commits: guests' first visit to `/events` hung on "Loading events" (the failed refresh cleared the whole cache); amber and grey badge text and the inactive tabs failed colour contrast; the account button's label did not contain its visible letters; the My bookings tabs pointed `aria-controls` at panels that do not exist. The `last-seats` spec of plan 05 was added after W8: two people, in two browser contexts (one 375 px wide), book the last 6 seats in the same moment; one gets them and the other "Could not book". CI has a new `e2e` job.
- W8: quick filters Free, Today and This weekend, on the events page and Manage events. The URL holds the chip (`free=1`, `when=today` / `when=weekend`), so a shared link stays true on any day; the dates are worked out from the viewer's local date (on Sunday, the weekend is that day only). The dates follow the calendar in a tab left open or a woken laptop: within 30 seconds, or at once on coming back to the tab. Today and This weekend replace each other; Free combines with either. Turning a chip on or off clears the values it replaces (prices for Free, dates for the others), typing one of them turns the chip off, and in a hand-made link with both, the chip wins. Text still waiting its 300 ms survives only a move that stays on the same list (another filter, a chip, Previous or Next, marked `SAME_LIST`); every other navigation (links, menus, Log out, Back, Forward, Clear filters, also while a page is still loading) throws it away, so it can't undo the move or bring a filter back. The Free chip drops it for the price boxes. From and To can be typed from the keyboard: a date is applied once its year has four digits (a half-typed one is dropped on leaving the box), and a calendar pick applies at once. The dates typed in one visit to a box share a history entry, so one Back undoes a retyped month; each calendar pick is its own step. A typed price the API can't take (below zero, or over 21,474,836 rupees) changes nothing: the price in use stays and shows again, the Free chip stays on and the page is kept. The same value in a shared link is ignored.
- Fixed after W8: the start-up session check could log out someone who had just activated their account (its late "no session" wiped the new sign-in, found by an intermittent Playwright failure). Its answer is now used only if nobody has signed in meanwhile. Login and Google were never exposed: `GuestOnly` shows a splash until the check ends.
- Fixed after W8: half-typed text in a price box (`-`, `1e`, `5-`) removed the price in use, because a number box reports it as empty. It is no longer sent; it stays in the box while typing (so `1e3` can be finished) and leaving the box shows the price in use again. Covered in Playwright only: jsdom can't produce this state.
- Fixed after W8: a name or venue over 100 characters (the most the search takes) emptied the box and dropped that filter; both boxes now stop at 100. The "nothing matches" message said "Try different words" even with only a chip on; it now says to change or clear the filters.
- Test warnings fixed: web tests that only passed through My bookings had no fake reply for its list, which printed MSW errors under load and still passed. The default replies now include an empty list, and any request without a reply fails its test.
- Fixed after audit group 4: the start-up session check cleared dead cookies, and a reply that arrived after a sign-in would have cleared the new ones. It no longer sends any cookie, and activation waits for it (at most 5 seconds), which also keeps its refresh from overwriting the new account's cookies.
- Audit group 1 (see "Audit fixes" below): the web app books with `POST /api/events/:id/book` and an `Idempotency-Key`, lists with `GET /api/bookings/me`; a double click sends one booking; Book is turned off with its reason ("Sold out", "Started") instead of removed; the admin forms say the price and seat limits; the filter text boxes no longer flash the old text while the URL catches up, and keep typing that is newer than the commit that arrives.

**Shared package**

- API: `ApiEnvelope`, `ApiErrorItem`, `PageMeta`, `Page<T>` (the API's `ok()` and `fail()` use them).
- Auth: `registerSchema`, `loginInSchema`, `emailSchema`, `resetPasswordSchema`, `googleAuthSchema`, `PublicUser`.
- Events: `createEventSchema`, `updateEventSchema` (no seats), `addSeatsSchema`, `searchEventsSchema`, `PublicEvent`, `EVENT_CATEGORIES`.
- Bookings: `bookTicketsSchema` (`{ tickets }`, 1 to 7), `idempotencyKeySchema` and `IDEMPOTENCY_KEY_HEADER`, `myBookingsSchema` (tabs), `PublicBooking`.
- Limits: `MAX_PRICE` (₹30,00,000 in paise), `MAX_SEATS` (1,000,000). Every schema sets its own plain messages; `messages.test.ts` fails on any Zod default wording.

**API: auth** (`/api/auth`)

- `register`: 201, emails an activation link, 409 for a duplicate email (also when two sign-ups race), `role` from the client ignored.
- `login`: same 401 for a wrong email or password; 403 `EMAIL_NOT_VERIFIED` (and a fresh link) before activation; session + httpOnly cookies.
- `verify/:token`, `verify/resend`, `password/forgot`, `password/reset/:token`: hashed one-time links, 10 minutes; reset logs out every device; same reply for unknown emails.
- `google`: signs in or signs up with a Google ID token checked on the server.
- `me`, `refresh` (rotation, 10-second grace for two tabs), `logout`.
- Email through the Gmail API when configured, otherwise printed in the terminal.

**API: events** (`/api/events`; list, search and one event are open to everyone (E12), changes need a login and `requireAdmin`)

- `GET /` (upcoming only, earliest first, 12 per page) and `GET /search` (name, venue, category, date and price ranges).
- `GET /:id`: one event, upcoming or started, only the `PublicEvent` fields; a deleted, unknown or malformed id is 404.
- `POST /`, `PUT /:id` (cannot change seats), `DELETE /:id` (soft delete, cancels confirmed bookings), `POST /:id/add-seats`.
- Codes are uppercase and unique forever (409, also when two requests race). Started events cannot be changed (409). Edit, delete and add-seats check "not deleted, not started" in the write itself, so an event that starts or is deleted meanwhile is never changed (409 / 404).
- Price up to ₹30,00,000; seats 1 to 1,000,000, and add-seats can't take an event past 1,000,000 (409).

**API: bookings** (login required, users and admins; the brief's paths)

- `POST /api/events/:id/book` with `{ tickets }` books 1 to 7; total = price at booking time × tickets (409 if it would not fit the database). One transaction inserts the booking and takes the seats with a conditional update (there, not started, enough seats), so two people can't both get the last seats.
- Optional `Idempotency-Key` header (DECISIONS B11): a repeat returns the first booking with 200; the same key for another event or count is 422 `IdempotencyKeyReused`; a refused booking doesn't use the key up. A unique `(userId, idempotencyKey)` makes the database decide, tested with five requests at once.
- `POST /api/bookings/:id/cancel`: own bookings only (403 otherwise), before the event starts, once; seats come back once even when two cancels race.
- `GET /api/bookings/me?tab=all|upcoming|past|cancelled`, newest first, with the event's details.
- The old `POST /api/bookings` and `GET /api/bookings` are gone (404).

**API: limits and errors:** a body over 100 kB is 413 "The request is too large"; every validation message is plain English.

**API: security (audit group 2, batch A):** helmet security headers on every reply, errors included, and no `X-Powered-By`; a login for an unknown email or a Google-only account still runs one bcrypt compare (against a stand-in hash made once by the same hasher), so the reply time doesn't tell which emails exist; the `effect` ReDoS advisory (through Prisma) is fixed with a pnpm override, and CI's new `audit` job fails on any high advisory.

**API: rate limiting (audit group 2, batch B; [backend/rate-limiting](backend/rate-limiting.md)):** one policy table (`utils/rateLimiter/policies.ts`, also in DECISIONS §5) on every route: 300 a minute per IP on all of `/api` except health; login 5 per 15 minutes per IP + email (a good login clears it) and 30 per IP; register, the two email-sending routes (per email and per IP; over the limit they give their usual reply, never a 429), activation and reset links, Google, refresh; booking and cancelling 20 a minute and admin changes 60 a minute, per user. Sliding window counter (rejected tries not counted), in Redis through one Lua script on Redis's clock; a circuit breaker (`utils/resilience/`) switches to an in-memory count after 5 failures and tries Redis again after 30 s; no `REDIS_URL` means memory only. 429 with `Retry-After`, `code: "RATE_LIMITED"` and "Try again in 12 minutes."; `RateLimit-*` headers on every reply. Email keys are hashed, IPv6 counts per /64, `trust proxy` is the number of proxies (`TRUST_PROXY`). The web app shows the message above the button on login, register and forgot password, never retries a 429, and says "Too many requests…" for a host's 429 without our envelope. The primary button's hover is now indigo-700 as DESIGN §2 says (the browser test of the limit found white on the old hover was 4.39:1, under AA's 4.5:1).

**API: caching (audit group 3, batch A; [backend/caching](backend/caching.md)):** the public list, search and event page come from Redis (`redis-cache`, its own client behind its own circuit breaker; off without `REDIS_CACHE_URL`). Cached entries hold everything but the seats; every reply adds the seats live from one query by primary key (`seatsFor`), which also leaves out a deleted event. Lists live 60 s and an event 5 minutes, each ± 10 %. Create, update and delete bump one version number (`INCR cache:v1:ver:events`); booking, cancelling and add-seats change only seats, so they don't. Redis failing, slow or still connecting is a miss; "not found" is never cached; many misses on one key run one query. Admins read through the same cache. The browser tests run with the cache on (test Redis, database 2), and the e2e seed empties it.

**API: booking emails (audit group 3, batch B; [backend/background-jobs](backend/background-jobs.md)):** booking, cancelling and deleting an event that had bookings write an outbox row (ids only) in the same transaction, then wake the relay. The relay leases ready rows (`UPDATE … SKIP LOCKED`), adds each to BullMQ with the row id as job id, and backs off while Redis is down (1 s doubling to 5 minutes, `FAILED` after 20); with nothing waiting it sleeps up to 10 minutes, so a free Neon database can scale to zero. `notifications` decides who to email (an event's delete: one email per person, read 100 at a time); `email` sends one, at most 2 a second, recorded in `SentEmail` so a retry doesn't send again. Gmail 429 and 5xx are retried, other 4xx fail at once. Emails show India time (IST), escape typed text, and no line break reaches a header. Without Redis the jobs run in the API process. `pnpm worker` runs them on their own (`START_WORKER_IN_API=false`). The e2e API runs them too, and `e2e/emails.spec.ts` reads the three emails.

**API: auth emails, cleanup, dashboard, readiness (audit group 3, batch C; [backend/background-jobs](backend/background-jobs.md)):** register, login before activating, resend and forgot password add an `auth.activation` or `auth.reset` job holding only the user's id; the worker makes the link (10 minutes) and sends it, so no token reaches Redis. Without Redis the job runs in the background, so the reply never waits for Gmail. The nightly cleanup (03:00 UTC, set up once as a BullMQ job scheduler, and once at startup; a timer without Redis) deletes expired sessions and links, and sent or failed outbox rows and sent-email keys older than 7 days, never a pending row. Bull Board at `/api/admin/queues`, admins only, with its own CSP (no Google Fonts) and a guard that allows reads and retrying failed jobs only; 503 without Redis. `/api/health/ready` reports the database, Redis, the cache and the queue (up, down, off); 503 only when the database is down. Shutdown runs its steps in order within 10 s, and the workers close at once while Redis is down (they used to wait for it, and the queues printed a stack trace per reconnect). The web app says "We've emailed you the details." after booking, "Everyone with a booking will be emailed." in the delete warning, and "We've emailed you a confirmation." in the cancel toast.

**Web: first load and live state (audit group 4):** the libraries are built into four files of their own, so no file is over 500 kB and a change to the app leaves them cached (a first visit is about as heavy as before, 229 kB gzip). The app asks `GET /api/auth/session` when it opens, so a guest's visit makes no failing request. An event that starts while a page is open turns Book into "Started" (in the booking dialog and on My bookings too) without a reload. A user who opens the admin page sees "Admins only".

**Web: share, calendar and dark mode (W9, W10):** the event page has Share (the phone's share sheet, otherwise the link is copied) and Add to calendar (Google Calendar or an `.ics` file, 2 hours long), also on confirmed upcoming bookings. A theme button in the top bar offers Light (default), Dark and System; the browser tests run axe on the pages in both themes. The not-found page's "404" is darker, as the old grey failed contrast.

**Admin:** `pnpm --filter @event-booking/api db:seed` creates a **verified** admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Safe to run again.

**Demo events:** `pnpm --filter @event-booking/api db:seed:demo` adds 16 upcoming events (`DEMO-` codes, all four categories, two free, one with 6 seats left, one sold out; enough for two pages) so the events page has something to show. A separate command: the admin seed never runs it, it skips events that are already there (safe to run again, keeps their seats), and it refuses to run when `NODE_ENV=production`.

**Database (Prisma 7.10.1):** `User`, `Session`, `VerificationLink`, `Event`, `Booking` (with `idempotencyKey`). CHECK constraints (hand-written in the migration): event seats 0 to 1,000,000, price 0 or more; booking tickets 1 or more, total 0 or more.

**Install:** `pnpm install` builds the shared package and generates the Prisma client (root `postinstall`), so a fresh clone can run `db:seed` straight away.

**Tests:** 692 API (unit + Supertest, 40 of them for the end-to-end seed, 54 against the test Redis; one contract suite runs on both rate-limit stores, another on both caches), 113 shared and 577 web (Vitest + Testing Library + MSW, 4 of them a check of the production build), all passing; plus 78 Playwright tests (`pnpm --filter @event-booking/web e2e`, run in CI by the `e2e` job, with the cache and the job queues on; they also pass with no Redis). Without Redis, every API test passes but the 54 Redis ones.

## Next: frontend (step 5)

The full plan is in [frontend/](frontend/architecture.md): architecture, routing and auth, data layer, pages, and [build order and testing](frontend/build-plan.md).
Each group is one red commit, then one green commit. **B** groups change the backend and add a decisions.md entry (drafts in the plan, added only after review).

### Core

| Group | What                                                                                      | Status  |
| ----- | ----------------------------------------------------------------------------------------- | ------- |
| D0    | Doc fixes F1–F9 from the plan; calendar rule UI1                                          | ✅ Done |
| W0    | Scaffold `apps/web`: Vite, Tailwind 4, shadcn, Vitest + MSW, proxy, lint rules            | ✅ Done |
| W1    | Envelope types moved to shared; HTTP client with refresh queue; session start; formatting | ✅ Done |
| W2    | App shell, router, guards, 404 and error pages                                            | ✅ Done |
| W3    | Auth pages: register, login, activate, forgot/reset, Google button                        | ✅ Done |
| B1    | Public event list and search (E12, added in B2)                                           | ✅ Done |
| B2    | `GET /api/events/:id` (E12)                                                               | ✅ Done |
| W4    | Events list: search, filters and pages in the URL, seat states                            | ✅ Done |
| W5    | Event page and booking dialog, back to the event after login                              | ✅ Done |
| W6    | My bookings: tabs, cancel                                                                 | ✅ Done |
| W7    | Admin events (lazy): table, create, edit, add seats, delete                               | ✅ Done |
| P1    | Playwright: core user flows + accessibility (seed runs on the test DB only)               | ✅ Done |

### Extras (in this order)

| Group    | Feature                                       | Status  |
| -------- | --------------------------------------------- | ------- |
| W8       | X2 quick filters: Free, Today, This weekend   | ✅ Done |
| W9       | X3 share link, add to calendar                | ✅ Done |
| W10      | X4 dark mode                                  | ✅ Done |
| B3 + W11 | X1 sorting (E14)                              | ✅ Done |
| B4 + W12 | X6 admin stats (E15)                          | ✅ Done |
| B5 + W13 | X5 profile: change name, change password (U1) | ✅ Done |
| B6 + W14 | X7 "Selling fast" badge (E16)                 | ✅ Done |
| B7 + W15 | X8 event description (E17)                    | ✅ Done |
| B8 + W16 | X9 admins see past events (E18)               | ✅ Done |
| B9 + W17 | X10 My bookings in pages (B10)                | ✅ Done |
| P2       | Playwright: extra user flows                  | ✅ Done |

E12 reviewed (goes in with B2). E14–E18, U1 and B10 approved; each goes into decisions.md with its group (E13 no longer used).

**Full check after W17 (2026-12-13):** lint, format, typecheck and build pass; 121 shared, 786 API and 622 web tests; 89 Playwright tests (one locator was fixed and that file run again). First load 234,082 of 235,520 bytes, so the limit is unchanged. In-app notifications are not built. Known and not fixed: a NUL character in a search (`name=a%00b`) answers 500.

### Finish

| Step | What                                                                                             | Status  |
| ---- | ------------------------------------------------------------------------------------------------ | ------- |
| F1   | The app is called **Seatwise**: logo, favicon, tab titles, calendar file, emails; 320px bar      | ✅ Done |
| F2   | 500s from a NUL character or a badly encoded address are now 400                                 | ✅ Done |
| F3   | Coverage (`pnpm coverage`) and [test report](test-report.md)                                     | ✅ Done |
| F4   | Screenshots, [README](../README.md), architecture, ADRs                                          | ✅ Done |
| F5   | Hand cursor on everything clickable, hover on every link                                         | ✅ Done |
| F6   | Focus is a thin dark line (light in dark mode); hand cursor on options, date pickers, checkboxes | ✅ Done |

### Audit fixes (in this order, before the extras)

An audit against the brief found 24 problems (numbered in the audit). They are fixed in five groups, each one red commit and one green commit.

| Group | Problems                                                                                                                                                                                                                                                  | Status  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1     | 1 brief's paths, 4 double booking + Idempotency-Key, 5 Book turned off, 8 500s on limits, 9 fresh clone, 10 text box flicker, 22 race on edit/delete/add-seats, 14 CHECKs, 19 plain messages                                                              | ✅ Done |
| 2     | 12 security headers, 13 login timing, 15 dependency advisory (batch A); then rate limiting ([backend/rate-limiting](backend/rate-limiting.md)), which covers 7 (batch B)                                                                                  | ✅ Done |
| 3     | Caching ([backend/caching](backend/caching.md)) (batch A), then background jobs ([backend/background-jobs](backend/background-jobs.md)): outbox and booking emails (batch B), auth emails, cleanup, dashboard, readiness (batch C), which cover 17 and 18 | ✅ Done |
| 4     | 16 bundle size, 20 failing requests on a guest's load, 21 "Started" only on load, 23 silent redirect from /admin/events                                                                                                                                   | ✅ Done |
| 5     | 11 coverage report, deploy, README (3), prompts/ (2)                                                                                                                                                                                                      | ⬜      |

## Run it locally

```bash
docker compose up -d --wait      # dev and test databases, and Redis (dev, cache, test)
cp apps/api/.env.example apps/api/.env # then fill JWT_SECRET and JWT_REFRESH_SECRET (openssl rand -hex 32),
                                 # ADMIN_EMAIL and ADMIN_PASSWORD; Google/Gmail values are optional
pnpm install                     # also builds the shared package and the Prisma client
cd apps/api && pnpm db:migrate && pnpm db:seed && cd ../..
pnpm --filter @event-booking/api db:seed:demo   # optional: 16 sample events to look at (never runs by itself)
pnpm test                        # the test DB is in memory: after restarting Docker, run
                                 # DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
pnpm --filter @event-booking/api dev    # the API on http://localhost:4000
pnpm --filter @event-booking/web dev    # the web app on http://localhost:5173 (in a second terminal)
```

## Things to remember

- pnpm 11 reads settings from `pnpm-workspace.yaml`, not `.npmrc`. Native builds must be listed under `allowBuilds`.
- pnpm blocks packages released in the last day; pick the previous version instead of adding an exception.
- TypeScript is pinned to **6.0.3** (typescript-eslint needs < 6.1). TS 6 defaults `types` to `[]`.
- Prisma's npm `latest` is an 8.x release candidate; this project uses the **7.10.1** API.
- `prisma migrate dev` needs an interactive terminal. Elsewhere, write the migration with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` and apply it with `db:deploy`.
- Express 5 sends errors from async handlers to `errorHandler` by itself, so there is no `catchError` wrapper.
- `Event.name` is `citext` with the `und-x-icu` collation (E14). The extension and collation are only in the migration SQL; a new migration that changes that column must keep them.
- The Playwright API keeps the real login limit and counts in Redis database 1 of the test Redis; the e2e seed empties it (and only it) before each spec file.
- Deleted events' codes stay reserved; seats change only by booking, cancelling and add-seats.
- Accounts made before activation existed are "not activated"; logging in emails them a link.
- The limiter's Redis client keeps its offline queue only until the first connect or error: with it off from the start, the first command after start-up fails before the connection is up.
- The API tests multiply every limit by 1,000 (`NODE_ENV=test`); the e2e API keeps the real login limit and counts in Redis database 1.
