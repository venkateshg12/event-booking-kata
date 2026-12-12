# Frontend 5: Build order and testing

The order we build in, as red/green groups like the backend, what each group tests, and when a group is done.
Way of working ([TRACKER.md](../TRACKER.md)): **one red commit with a group's tests, then one green commit with the code**. Refactor only when really needed. You decide and commit.

_Written: 2026-12-12._

---

## 1. How we test

| Layer                | Tool                                                | Tests                                                                     | Talks to               |
| -------------------- | --------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------- |
| **Logic**            | Vitest                                              | Formatting, `seatState`, `filtersToQuery`, `safeRedirect`, `ics`, schemas | nothing                |
| **Hooks**            | Vitest + `renderHook`                               | `useEventFilters` (URL rules), mutation reload lists                      | MSW                    |
| **Components/pages** | Vitest + React Testing Library + user-event + jsdom | What a user sees and does: fill a form, click Book, see the popup         | MSW                    |
| **HTTP client**      | Vitest                                              | Refresh-and-retry queue, NO_REFRESH, `onSessionExpired`                   | MSW                    |
| **User flows**       | Playwright + `@axe-core/playwright`                 | The main journeys in a real browser, plus accessibility                   | **Real API + test DB** |
| **Backend groups**   | Vitest + Supertest (as before)                      | Service unit tests with fakes, API tests on the test DB                   | test DB                |

### Rules

- **Test what the user sees, not how it's built.** Find things by role and label (`getByRole('button', { name: 'Book 2 tickets' })`), never by class or test id unless nothing else works.
- **MSW fakes the API, not our code.** Handlers return real envelopes built from factories (`makeEvent()`, `makeBooking()`, `makeUser()`) typed with the shared types, so a changed response type breaks the tests at compile time.
- **Unhandled requests fail the test:** `server.listen({ onUnhandledFrame: 'error' })` (MSW 3 name, checked in the 3.0.10 package; `onUnhandledRequest` no longer exists). `server.resetHandlers()` after each test; a test changes a reply with `server.use(...)`.
- **Fresh state per test:** a new `QueryClient` (`retry: false`) per render; the auth store reset with `useAuthStore.setState(useAuthStore.getInitialState())`.
- **`renderWithProviders(ui, { route, user })`** wraps a test in the router (memory router at `route`), the query client, and a starting user, so every test sets up the same way.
- **Time:** tests that depend on "now" (started, Today, This weekend) use `vi.setSystemTime`.
- **jest-dom with Vitest:** `import '@testing-library/jest-dom/vitest'` in `src/test/setup.ts` (v8.0.0 has a `./vitest` entry; checked).

### Playwright setup

- Runs against the **real API on the test database** (port 5441) and the built web app (`vite preview`), started by `playwright.config.ts` `webServer`. Chromium only in CI to keep it fast; Firefox and WebKit locally if wanted.
- One worker: the test database is shared (same reason API test files run one at a time).
- Data: a small test-only script `apps/api/test/e2e/seed.ts` clears the tables and inserts a verified user, an admin and a few events (some nearly sold out). It reuses the existing seed helper, adds no product code, and runs before each spec file.
- **The seed only ever touches the test database.** Before anything else it checks that `DATABASE_URL` points at `localhost:5441/event_booking_test` and stops with an error otherwise, so it can't run against dev (5440) or production. A unit test covers that check: dev and production-looking URLs are refused.
- Every spec runs `new AxeBuilder({ page }).analyze()` on each page it visits and expects no violations.
- CI: a new `e2e` job after the current one: install Chromium (`pnpm exec playwright install --with-deps chromium`), migrate the test DB, run, upload the report on failure.

---

## 2. Build order

```
D0 docs ─► W0 scaffold ─► W1 foundation ─► W2 shell + guards ─► W3 auth pages
   ─► B1 public events ─► B2 event by id ─► W4 events list ─► W5 event page + booking
   ─► W6 my bookings ─► W7 admin ─► P1 core user flows
   ─► extras: W8 (X2) ─► W9 (X3) ─► W10 (X4) ─► B3+W11 (X1) ─► B4+W12 (X6) ─► B5+W13 (X5)
              ─► B6+W14 (X7) ─► B7+W15 (X8) ─► B8+W16 (X9) ─► B9+W17 (X10) ─► P2 extra flows
```

**B1 comes before the events page (W4)**, as you asked: the events page is built public from its first line, so it never has a "login required" version to undo.

Every backend group (B…) is its own red/green pair with its own DECISIONS.md entry, written out below for your review.

---

## 3. Core groups

### D0 — Doc fixes (you)

Apply F1–F9 from [02-routing-and-auth.md](02-routing-and-auth.md) §9. One `docs:` commit. No code.

### W0 — Scaffold `apps/web`

| Red: tests                                                                         | Green: code                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `App.test.tsx`: the app renders "Event Booking" in a banner                        | Vite + React + TS, Tailwind 4 (`@tailwindcss/vite`), shadcn init (Radix), `@` alias (`paths`, no `baseUrl`), Vitest + jsdom + jest-dom setup, MSW server with `onUnhandledFrame: 'error'`, Vite `/api` proxy, `vercel.json`, Inter font, DESIGN §2 colour variables |
| CI already runs `pnpm test`, lint, typecheck and build for every package via Turbo | Add `apps/web` scripts (`dev`, `build`, `test`, `typecheck`); ESLint React rules and the two `no-restricted-imports` rules                                                                                                                                          |

### W1 — Foundation: shared types, HTTP client, session, formatting

| Red: tests                                                                                                                                                                                                    | Green: code              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `http.test.ts`: a 401 refreshes once and retries; three 401s together share **one** refresh; a NO_REFRESH URL is not refreshed; a retried 401 is not retried again; a failed refresh calls `onSessionExpired` | `lib/http.ts`            |
| `apiError.test.ts`: envelope → `{ status, code, message, fieldErrors }`; no reply → `status: null` and the offline message                                                                                    | `lib/apiError.ts`        |
| `loadSession.test.ts`: 200 → user set, status ready; 401 + failed refresh → guest, status ready; network error → guest                                                                                        | `features/auth/session/` |
| `safeRedirect.test.ts`: `/bookings?tab=past` kept; `//evil.com`, `/\evil.com`, `https://…`, empty → `/events`                                                                                                 | `safeRedirect.ts`        |
| `price.test.ts`, `date.test.ts`, `seats.test.ts`: every row of DESIGN §3 (₹500, ₹1,250.50, Free, `SAT, 1 MAR · 6:30 PM`…)                                                                                     | `utils/format/`          |

Plus a **refactor commit first** (no behaviour change): move `ApiEnvelope` and `ApiError` (as `ApiErrorItem`) into `packages/shared/src/api.ts`, add `PageMeta` and `Page<T>`; the API imports them. All 178 API tests stay green.

### W2 — App shell, router and guards

| Red: tests                                                                                            | Green: code                          |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Guest sees Log in / Sign up; user sees My bookings and the avatar menu; admin also sees Manage events | `AppLayout`, `UserMenu`              |
| While the session loads: `/events` renders at once; `/bookings` shows the splash                      | `RequireAuth`, store `status`        |
| Guest on `/bookings?tab=past` → `/login?redirect=%2Fbookings%3Ftab%3Dpast`                            | `RequireAuth`                        |
| User on `/admin/events` → `/events`                                                                   | `RequireAdmin`                       |
| Logged-in user on `/login` → `/events` (or `redirect`)                                                | `GuestOnly`                          |
| Unknown path → 404 page; a page that throws → error boundary with Reload                              | `NotFoundPage`, `RouteErrorBoundary` |
| Log out → store cleared **and** query cache cleared                                                   | `useLogout`, `clearSession`          |
| Phone width: links are in the menu sheet                                                              | phone menu                           |

`/events` is a placeholder page here; W4 fills it.

### W3 — Auth pages

| Red: tests                                                                                                                                 | Green: code                    |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| Register: field errors from the shared schema; 409 → under Email; success → "Check your email" popup → Go to login keeps `redirect`        | `RegisterPage`                 |
| Login: 401 → "Invalid email or password" (one line); 403 `EMAIL_NOT_VERIFIED` → info popup with **OK**; success → `safeRedirect(redirect)` | `LoginPage`                    |
| Verify: posts **once** even under StrictMode; success → `/events` + toast; failure → "Link expired" popup                                  | `VerifyEmailPage`              |
| Forgot: always the same success popup                                                                                                      | `ForgotPasswordPage`           |
| Reset: confirm must match (browser only, only `password` sent); 400 → expired message with link                                            | `ResetPasswordPage`            |
| Google button hidden without `VITE_GOOGLE_CLIENT_ID`                                                                                       | `GoogleSignInButton` (auth §7) |

### B1 — Public events change (backend)

Full detail in [02-routing-and-auth.md](02-routing-and-auth.md) §8: tests (including "a started event is not in a logged-out list or search"), old test to change (`event.test.ts` lines 88–91), route change. E12 is added in B2.

### B2 — `GET /api/events/:id` (backend)

| Red: tests                                                                                                        | Green: code                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| API: guest gets 200 with exactly the `PublicEvent` keys                                                           | `router.get('/:id', controller.get)`, registered **after** `/search` so "search" is not read as an id |
| API: guest, user and admin get the same reply                                                                     |                                                                                                       |
| API: an event that **has started** is returned with 200 (old shared links, My bookings links)                     | `eventService.get(id)` checks `deletedAt` only, not `startsAt`                                        |
| API: a **deleted** event → 404 "Event not found", for guests, users **and admins**; an unknown id → 404 (not 500) | `appAssert(event && !event.deletedAt, NOT_FOUND, 'Event not found')`                                  |
| API: a deleted event whose bookings were cancelled (E8) still 404s, even for the user who booked it               |                                                                                                       |
| Unit: `get` returns `toPublicEvent` of a started event; throws 404 for a deleted one (fake clock, fake repo)      |                                                                                                       |

DECISIONS entry: **E12** (text in [02](02-routing-and-auth.md) §8.6), added in this group's green commit. No separate entry: E12 covers this route, so **E13 is no longer used** (renumbering E14–E18 down is your call when you review them).

### W4 — Events list

| Red: tests                                                                                                                | Green: code                             |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `filtersToQuery`: rupees → paise, local days → ISO start/end of day, empty values dropped                                 | `utils/filtersToQuery.ts`               |
| `useEventFilters`: bad URL values dropped; any change resets page; text uses replace, chips push; defaults not in the URL | `hooks/useEventFilters.ts`              |
| No filters → `GET /api/events`; any filter → `/search`                                                                    | `events.api.ts`                         |
| Page shows 12 cards, pagination only when > 1 page; next page prefetched                                                  | `EventsPage`, `EventGrid`, `Pagination` |
| Four states: skeletons, both empty texts, error + Try again works                                                         | `QueryState`                            |
| Card: Sold out turns Book off and is its text; Only 6 left in amber; name links to `/events/:id`                          | `EventCard`, `SeatsBadge`, `seatState`  |
| Guest clicks Book → `/login?redirect=/events/:id?book=1`                                                                  | `BookButton`                            |
| Typing waits 300 ms before the request                                                                                    | debounce                                |

### W5 — Event page and booking

| Red: tests                                                                                                    | Green: code                                      |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Event page shows details; 404 → "Event not found"; started → Book off, reading "Started"                      | `EventDetailPage`                                |
| `?book=1` with a user opens the dialog and is removed from the URL; with a guest it does nothing              |                                                  |
| Stepper: 1 to `min(7, seats)`; + disabled at the limit with the reason; total updates; Free → "Book for free" | `BookingDialog`, `TicketStepper`, `PriceSummary` |
| Success → "Booking confirmed" popup → View my bookings; **list and that event's page reload**                 | `useBookTickets`                                 |
| 409 → "Could not book" popup with the server's message; that event reloads                                    |                                                  |
| Dialog can't be closed while sending                                                                          |                                                  |

### W6 — My bookings

| Red: tests                                                                                                                                   | Green: code                         |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Tabs read from and write to `?tab=`; bad tab → All                                                                                           | `MyBookingsPage`, `BookingTabs`     |
| Badges: Confirmed, Cancelled (with date), Ended                                                                                              | `BookingCard`, `BookingStatusBadge` |
| Cancel only on confirmed, not-started bookings                                                                                               |                                     |
| Cancel → warning popup; closing does nothing; "Yes, cancel it" → badge turns at once, toast; **bookings, list and that event's page reload** | `useCancelBooking`                  |
| 409 → error popup, list reloads                                                                                                              |                                     |
| Empty text per tab                                                                                                                           |                                     |

### W7 — Admin events (lazy)

| Red: tests                                                                                                              | Green: code                                    |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Admin route is a separate chunk (build output has an admin file; guest's first load doesn't request it — checked in P1) | lazy routes                                    |
| Table: code in mono, seats amber ≤ 10, red at 0; phone → cards                                                          | `EventTable`, `EventRowCards`                  |
| Create: code uppercased; rupees → paise; local time → ISO; seats only when creating; 409 code → under Code              | `EventFormDialog`, `features/admin/schemas.ts` |
| Edit: no seats field; 409 started → "Could not save" popup, table reloads                                               |                                                |
| Add seats: "Now 48, after: 73"; success toast                                                                           | `AddSeatsDialog`                               |
| Delete: warning popup → toast; lists, bookings and event page reload                                                    | `useDeleteEvent`                               |

### P1 — Core user flows (Playwright)

| Spec                      | Flow                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `browse.spec.ts`          | Guest opens `/events`, filters by category and price, opens an event, shares the URL (reload shows the same)                   |
| `book-and-cancel.spec.ts` | Guest clicks Book → logs in → back on the event with the dialog open → books 2 → sees it in My bookings → cancels → seats back |
| `auth.spec.ts`            | Register shows "Check your email"; wrong password message; logout returns to guest view                                        |
| `admin.spec.ts`           | Admin creates an event, edits it, adds seats, deletes it; a user can't open `/admin/events`                                    |
| `last-seats.spec.ts`      | Two browser contexts book the last seats; one gets "Could not book"                                                            |
| `accessibility.spec.ts`   | axe on guest pages, the booking dialog, My bookings, Manage events and its dialogs, at 1280 and 375 px                         |
| Every spec                | axe finds no violations; one run at 375 px wide                                                                                |

---

## 4. Extra groups

### W8 — X2 quick filters (frontend)

| Red                                                                                                                                                                     | Green                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `quickFilters`: Free → `maxPrice=0`; Today → today 00:00–23:59 local; This weekend → coming Sat 00:00 – Sun 23:59 (today if it is the weekend), with `vi.setSystemTime` | `utils/quickFilters.ts` |
| Chips toggle and show as pressed; setting a price or date by hand turns the matching chip off                                                                           | `QuickFilters`          |

### W9 — X3 share and calendar (frontend)

| Red                                                                                                                                                        | Green                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Share uses `navigator.share` when present, else copies and shows "Link copied"                                                                             | `ShareButton`                   |
| `.ics` text has the name, venue, start in UTC, a duration from `CALENDAR_DURATION_MINUTES` (`PT2H`), and escapes commas; Google link has the same end time | `utils/ics.ts`, `AddToCalendar` |
| Shown on confirmed upcoming booking cards only                                                                                                             | `BookingCard`                   |

### W10 — X4 dark mode (frontend)

| Red                                                                                                         | Green                                                  |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Choosing Dark adds `dark` to `<html>` and is remembered after reload; System follows `prefers-color-scheme` | `ThemeProvider`, `ThemeToggle`, script in `index.html` |
| axe passes in dark mode (P2)                                                                                | dark colour variables                                  |

### B3 + W11 — X1 sorting

**B3 (backend)**

| Red                                                                                                 | Green                     |
| --------------------------------------------------------------------------------------------------- | ------------------------- |
| Shared: `sort` accepts `date`, `price-asc`, `price-desc`, `name`; default `date`; anything else 400 | `searchEventsSchema.sort` |
| API: list and search order by each; ties broken by `id` so no event appears on two pages            | repository `orderBy`      |
| API: `sort` works with filters and pages                                                            |                           |

> | E14 | **Sorting:** list and search take `sort` = `date` (default, soonest first), `price-asc`, `price-desc` or `name` (A→Z, ignoring case). Ties are broken by start time, then id. |

**W11 (web):** `SortSelect`; `sort` in the URL (left out when `date`); changing sort resets the page.

### B4 + W12 — X6 admin stats

**B4 (backend)** — new admin-only router `/api/admin` (`authenticate, requireAdmin` on the whole router).

| Red                                                                                                                                           | Green                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `GET /api/admin/events` → each event with `totalSeats`, `ticketsSold`, `revenue`, `confirmedBookings`; same filters, sort and pages as search | `admin.route.ts`, `admin.controller.ts`, `admin.service.ts` |
| `totalSeats = seatsAvailable + confirmed tickets`: stays right after book, cancel and add-seats (one test each)                               | one grouped query per page                                  |
| `revenue` = sum of confirmed `totalPrice` (a cancelled booking doesn't count; a price change doesn't change it, E11)                          |                                                             |
| `GET /api/admin/stats` → `{ upcomingEvents, ticketsSold, revenue, averageFill }` over upcoming, not deleted events                            |                                                             |
| Guest 401, user 403 on both                                                                                                                   |                                                             |
| Shared types `AdminEvent`, `AdminStats`                                                                                                       | `packages/shared/src/admin.ts`                              |

> | E15 | **Admin stats** come from bookings, never a stored counter: total seats = seats available + tickets in confirmed bookings; sold = confirmed tickets; revenue = sum of confirmed bookings' totals. Admin-only routes live under `/api/admin`. |

**W12 (web):** the admin table switches to `/api/admin/events` and gains a Sold column; new lazy `/admin/stats` page with `StatTiles` and the fill table; booking, cancel and admin hooks add `adminKeys.all` to their reload lists.

### B5 + W13 — X5 profile

**B5 (backend)**

| Red                                                                                                                                                             | Green                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `PATCH /api/auth/me { name }` → updated `PublicUser`; name rules from `registerSchema`                                                                          | `updateNameSchema` (shared), service, route |
| `POST /api/auth/password/change { currentPassword, password }`: wrong current → 400 on `currentPassword`; success keeps **this** session and deletes the others | `changePasswordSchema` (shared), service    |
| Google-only account (no password) → 400 "This account has no password. Use Forgot password to set one."                                                         |                                             |
| `PublicUser` gains `hasPassword: boolean`                                                                                                                       | `toPublicUser`                              |
| Both need a login (401)                                                                                                                                         |                                             |

> | U1 | **Profile:** a user can change their name and, if the account has a password, change it by giving the current one. Changing the password logs out every other device but keeps this one. Email and role can't be changed. `PublicUser` has `hasPassword`. |

**W13 (web):** lazy `/profile` page, `NameForm`, `ChangePasswordForm` (or the Google note), Profile link in the user menu.

### B6 + W14 — X7 selling fast

**B6 (backend)**

| Red                                                                                                                                              | Green                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `sellingFast` is true when confirmed tickets ≥ `SELLING_FAST_SHARE` (0.7) of total seats **and** seats are left; false when sold out or below it | worked out in the event service from the same grouped query as B4 |
| It is in list, search and `GET /:id` replies; no sold count is exposed                                                                           | `PublicEvent.sellingFast`                                         |
| After a cancel drops sales below the share, it turns false                                                                                       |                                                                   |

> | E16 | **Selling fast:** an event is "selling fast" when at least 70% of its total seats (E15) are in confirmed bookings and some are left. The 70% is one constant, `SELLING_FAST_SHARE`, in `packages/shared`. The API sends only `sellingFast: true/false`, never sales numbers. |

**W14 (web):** `seatState` gains `sellingFast` (order: Started, Sold out, Only _n_ left, Selling fast); factories gain the field.

### B7 + W15 — X8 description

**B7 (backend)** — migration: nullable `description TEXT` column; existing rows stay null.

| Red                                                                                                | Green           |
| -------------------------------------------------------------------------------------------------- | --------------- |
| Create and update accept an optional `description`: trimmed, at most 2000 characters, empty → null | shared schemas  |
| Replies include `description` (`string \| null`)                                                   | `toPublicEvent` |
| Search does not look inside descriptions (E10 unchanged)                                           |                 |

> | E17 | **Description:** an event may have a description of up to 2000 characters (trimmed; empty means none). It is plain text, shown on the event page, and not searched. |

**W15 (web):** textarea with counter in the event form; `EventDescription` on the event page with line breaks kept (`whitespace-pre-line`, never HTML).

### B8 + W16 — X9 admin past events

**B8 (backend)**

| Red                                                                                                                    | Green                            |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `GET /api/admin/events?when=past` → started, not deleted events, **latest first**; `when=upcoming` (default) unchanged | `when` in an admin search schema |
| `/api/admin/stats?when=past` gives the same totals for past events                                                     |                                  |
| Public list and search ignore `when` (E9 unchanged)                                                                    |                                  |

> | E18 | **Admins can list past events** (`when=past` on `/api/admin/events` and `/api/admin/stats`), latest first. They still can't change them (E7). The public list stays upcoming only (E9). |

**W16 (web):** Upcoming / Past switch on the admin pages (in the URL); row menu disabled for started events with the reason.

### B9 + W17 — X10 My bookings in pages

**B9 (backend)**

| Red                                                                                                               | Green                                                   |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `GET /api/bookings/me?tab=all&page=2` → 10 a page, newest first, with `meta` like events                          | `myBookingsSchema.page`, repository `skip/take` + count |
| No `page` → page 1 (old callers still work)                                                                       |                                                         |
| Existing `GET /api/bookings/me` tests: still pass (each creates fewer than 10 bookings); they gain a `meta` check |                                                         |

> | B10 | **My Bookings is paged:** 10 bookings a page, newest first, with the same `meta` as events. |

**W17 (web):** `useMyBookings` becomes `useInfiniteQuery`; **Load more** button with "Showing 10 of 23"; cancel still updates the card in place.

### P2 — Extra user flows (Playwright)

Sort and quick filters survive a reload; share copies the link; dark mode passes axe; admin stats change after a booking; profile name change shows in the top bar; selling fast appears after enough bookings; past tab shows a started event with its menu disabled; Load more on My bookings.

---

## 5. Done checklist (every group)

- [ ] Red commit: the new tests fail **for the right reason** (missing code, not a typo).
- [ ] Green commit: all tests pass: `pnpm test` (API, shared, web).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm format:check` pass.
- [ ] Every data screen touched has loading, empty, error and data states.
- [ ] Works with the keyboard only; focus is visible; dialogs return focus.
- [ ] Looks right at 375 px and 1280 px wide; nothing scrolls sideways.
- [ ] New strings follow DESIGN.md wording; prices and dates go through `utils/format/`.
- [ ] Imports follow the two rules (lint passes).
- [ ] Backend groups: DECISIONS.md entry added; shared package rebuilt; migration applied to dev **and** test DB.
- [ ] TRACKER.md updated (you ask, I write).
- [ ] Commit command ready, adding only this group's files.

---

## 6. Summary

| Kind       | Groups                        | Count |
| ---------- | ----------------------------- | ----- |
| Docs       | D0                            | 1     |
| Web core   | W0–W7                         | 8     |
| Backend    | B1, B2 (core); B3–B9 (extras) | 9     |
| Web extra  | W8–W17                        | 10    |
| End-to-end | P1, P2                        | 2     |

New DECISIONS.md entries: **E12, E14–E18, U1, B10** (E13 not used), plus the fixes F1–F9.
