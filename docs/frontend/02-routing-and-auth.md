# Frontend 2: Routing and auth

Every route, who may open it, how the session is loaded, the refresh-and-retry queue, the Google button, the password pages, and the **Public events change**.
Backend auth design: [auth/JWT_AUTHENTICATION.md](../auth/JWT_AUTHENTICATION.md). Rules: [DECISIONS.md](../DECISIONS.md).

_Written: 2026-12-12._

---

## 1. Routes

| Path                     | Page                | Who          | Otherwise                                                      | Loaded |
| ------------------------ | ------------------- | ------------ | -------------------------------------------------------------- | ------ |
| `/`                      | —                   | Everyone     | Redirects to `/events`                                         | —      |
| `/events`                | EventsPage          | **Everyone** | —                                                              | Main   |
| `/events/:id`            | EventDetailPage     | **Everyone** | —                                                              | Main   |
| `/login`                 | LoginPage           | Guests       | Logged in → `redirect` or `/events`                            | Lazy   |
| `/register`              | RegisterPage        | Guests       | Logged in → `/events`                                          | Lazy   |
| `/forgot-password`       | ForgotPasswordPage  | Guests       | Logged in → `/events`                                          | Lazy   |
| `/password/reset/:token` | ResetPasswordPage   | Guests       | Logged in → `/events`                                          | Lazy   |
| `/auth/verify/:token`    | VerifyEmailPage     | Everyone     | (Logs the user in; a logged-in user just goes on to `/events`) | Lazy   |
| `/bookings`              | MyBookingsPage      | Logged in    | → `/login?redirect=/bookings`                                  | Main   |
| `/profile`               | ProfilePage (X5)    | Logged in    | → `/login?redirect=/profile`                                   | Lazy   |
| `/admin/events`          | ManageEventsPage    | Admins       | Guest → login; user → `/events`                                | Lazy   |
| `/admin/stats`           | AdminStatsPage (X6) | Admins       | Guest → login; user → `/events`                                | Lazy   |
| `*`                      | NotFoundPage        | Everyone     | —                                                              | Main   |

Paths are built only through `app/router/paths.ts` (`paths.event(id)`, `paths.login({ redirect })`), so a renamed path changes in one place.

`/auth/verify/:token` is open to everyone, not "guests only": a user who is logged in on another account and clicks an activation link should still see it work, not be bounced away.

### The route tree

```tsx
// app/router/routes.tsx (shape, not final code)
export const routes: RouteObject[] = [
  {
    path: '/',
    Component: RootLayout, // ScrollRestoration, Toaster target, progress bar
    ErrorBoundary: RouteErrorBoundary,
    HydrateFallback: () => <Splash label="Loading" />, // first load of a lazy page
    children: [
      { index: true, element: <Navigate to="/events" replace /> },

      {
        Component: AppLayout,
        children: [
          // top bar
          { path: 'events', Component: EventsPage },
          { path: 'events/:id', Component: EventDetailPage },

          {
            Component: RequireAuth,
            children: [
              { path: 'bookings', Component: MyBookingsPage },
              { path: 'profile', lazy: () => import('@/features/profile/pages/ProfilePage') },

              {
                Component: RequireAdmin,
                children: [
                  {
                    path: 'admin/events',
                    lazy: () => import('@/features/admin/pages/ManageEventsPage'),
                  },
                  {
                    path: 'admin/stats',
                    lazy: () => import('@/features/admin/pages/AdminStatsPage'),
                  },
                ],
              },
            ],
          },
          { path: '*', Component: NotFoundPage }, // inside AppLayout, so the top bar stays
        ],
      },

      {
        Component: AuthLayout,
        children: [
          // centred card, no top bar
          { path: 'auth/verify/:token', lazy: authPage('VerifyEmailPage') },
          {
            Component: GuestOnly,
            children: [
              { path: 'login', lazy: authPage('LoginPage') },
              { path: 'register', lazy: authPage('RegisterPage') },
              { path: 'forgot-password', lazy: authPage('ForgotPasswordPage') },
              { path: 'password/reset/:token', lazy: authPage('ResetPasswordPage') },
            ],
          },
        ],
      },
    ],
  },
];

// app/router/router.tsx: only this, made once outside React.
export const router = createBrowserRouter(routes);
```

**Why two files:** `routes.tsx` is plain data, so tests render the real routes in a memory router at any URL (`test/renderApp.tsx`); `router.tsx` makes the one browser router the app uses. The not-found page sits inside `AppLayout`, so a wrong link still shows the top bar.

The guards are **layout routes without a path**: one place per rule, and pages never check roles themselves (ARCHITECTURE: "Route guards are layout routes in `app/router/routes.tsx`").

---

## 2. Guards

| Guard          | Session still loading | Guest                                                         | User                                | Admin       |
| -------------- | --------------------- | ------------------------------------------------------------- | ----------------------------------- | ----------- |
| `RequireAuth`  | `<Splash />`          | `<Navigate to=/login?redirect=<current path+search> replace>` | `<Outlet/>`                         | `<Outlet/>` |
| `RequireAdmin` | (inside RequireAuth)  | —                                                             | "Admins only" page                  | `<Outlet/>` |
| `GuestOnly`    | `<Splash />`          | `<Outlet/>`                                                   | Navigate to `redirect` or `/events` | same        |

**Why components and not React Router middleware:** React Router 8 can guard routes with `middleware` that throws `redirect()`. That runs before React renders and would need its own copy of "who is logged in", outside Zustand. Our session lives in the Zustand store, which components already read; a guard component re-checks automatically when the store changes (for example, a refresh fails and the user is logged out while on `/bookings`). One source of truth wins over a slightly earlier redirect.

**Admins and the 403:** the API is the real lock. A user who forces the admin page open still gets 403 from every admin call; the guard only keeps the screen honest.

---

## 3. Auth store

```ts
// features/auth/store/auth.store.ts
type SessionStatus = 'loading' | 'ready';

type AuthState = {
  user: PublicUser | null;
  status: SessionStatus; // 'loading' until the first /session answer
  setUser: (user: PublicUser) => void;
  clearUser: () => void; // user → null, status → 'ready' (the store only; to log out, call clearSession)
};
```

- Holds **only** the user and whether the first check is done (DECISIONS §1: Zustand holds only the logged-in user). Never a token: they are httpOnly cookies.
- `status` is the one addition to the auth §7 store. Without it, "no user yet" and "not logged in" look the same, and a logged-in user would be bounced to `/login` for a moment on every reload.
- Selectors: `useCurrentUser()`, `useIsAdmin()`, `useSessionReady()` — components never read the whole store.

### Logging out and the cache

When the user changes, data cached for the old user must go (auth §7 clears only the store):

| Event                          | Store            | TanStack cache                                                                |
| ------------------------------ | ---------------- | ----------------------------------------------------------------------------- |
| Log out (button)               | `clearSession()` | `queryClient.clear()` — everything goes                                       |
| Refresh failed (session ended) | `clearSession()` | `queryClient.clear()`                                                         |
| Log in / Google / activation   | `setUser(user)`  | `removeQueries` for `bookings`, `admin`, `profile` keys; public `events` stay |

`clearSession()` in `features/auth/session/session.ts` calls the store's `clearUser()` **and** `queryClient.clear()`, so nothing can do only one of them.

---

## 4. Loading the session on app start

**Public pages never wait for the session check.** Only guarded routes show the splash.

```
main.tsx
  loadSession()            ← called once, outside React (no double call in StrictMode)
  render <RouterProvider>  ← straight away, without waiting

loadSession:
  GET /api/auth/session
    200 { user }        → setUser(user)     status = 'ready'
    200 { user: null }  → clearUser()       a guest
    401 (old access token of a live session)
             → interceptor tries POST /api/auth/refresh
             ok   → retries /session → setUser(user)
             fail → clearUser()
    no reply → clearUser()
```

The activation page sends its request as soon as it opens, so it first waits for this check (`afterStartUpCheck`, at most 5 seconds; a failed check counts as done). Otherwise the check's refresh could set an older account's cookies over the new ones. Login and Google need nothing: `GuestOnly` shows the splash until the check ends.

| Page while `status === 'loading'`   | Shows                                                                                                                                      |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `/events`, `/events/:id`, 404       | The page right away. In the top bar, the account area shows a small skeleton circle (not "Log in", which would flash for logged-in users). |
| `/bookings`, `/profile`, `/admin/*` | `<Splash />`: app name and a small spinner, centred.                                                                                       |
| Auth pages                          | `<Splash />` (so a logged-in user doesn't see the login form flash).                                                                       |
| "Book" on an event                  | Disabled with a spinner until the status is known (a click must not go to login for a user who is logged in).                              |

A guest makes one request, and it succeeds. It used to be two that failed (`/me` → 401, `/refresh` → 401), which the browser showed as errors (audit problem 20). `/session` replies 401 only when a refresh can help, so a returning user whose access token ran out is still refreshed on start.

---

## 5. Return to the same page after login

| Where the user was                    | Sent to                                    | After login                         |
| ------------------------------------- | ------------------------------------------ | ----------------------------------- |
| A guarded page (`/bookings?tab=past`) | `/login?redirect=%2Fbookings%3Ftab%3Dpast` | Back to `/bookings?tab=past`        |
| "Book" on `/events/:id`               | `/login?redirect=/events/:id?book=1`       | The event page, booking dialog open |
| "Book" on a card in `/events`         | `/login?redirect=/events/:id?book=1`       | The event page, booking dialog open |
| Login link in the top bar             | `/login?redirect=<current page>`           | Back where they were                |

- `?book=1` on the event page opens the booking dialog **only if** a user is logged in, the event can be booked, and then removes `book` from the URL (`replace`), so Back doesn't reopen it.
- "Create an account" on the login page carries the same `redirect` to `/register`. Register doesn't log in (activation), so the redirect is kept in the activation popup's "Go to login" link.
- Google sign-in on the login page uses the same `redirect`.

**`safeRedirect(value)`** stops the link being used to send people to another website:

```ts
// Only paths on our own site. "//evil.com" and "/\evil.com" are other websites to a browser.
export const safeRedirect = (value: string | null, fallback = '/events') =>
  value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')
    ? value
    : fallback;
```

---

## 6. The Axios refresh-and-retry queue

The code is auth §7's `http.ts`, with two changes (fix F6 below): it reports a dead session through `onSessionExpired` instead of importing the store, and it types replies with the shared envelope.

```
request → 401?
  ├─ no                                   → return as usual
  ├─ already retried, or a NO_REFRESH URL → reject (wrong details, not an old token)
  └─ yes
       refreshing ??= POST /auth/refresh   ← only the first 401 starts it
       every other 401 meanwhile awaits the same promise   ← the queue
         ok   → retry each original request once
         fail → onSessionExpired() → clearSession + queryClient.clear(); reject
```

| Case                                    | What happens                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Three requests fail together            | One refresh. All three wait for it, then retry.                                                                                             |
| Two tabs refresh at the same moment     | The API's 10-second grace (DECISIONS §4) accepts both, so neither is logged out.                                                            |
| A wrong password on `/auth/login` (401) | In NO_REFRESH: shown as "Invalid email or password", never refreshed.                                                                       |
| A retried request gets 401 again        | `retried` is set, so it is rejected, not looped.                                                                                            |
| Refresh fails while on `/bookings`      | `RequireAuth` sees `user = null` and sends the user to `/login?redirect=/bookings`; a toast says "Your session ended. Please log in again." |
| Refresh fails while on `/events`        | The page stays (it's public); the top bar now shows Log in / Sign up.                                                                       |

NO_REFRESH list (from auth §7): `/auth/login`, `/auth/register`, `/auth/google`, `/auth/refresh`, `/auth/password`, `/auth/verify`.

No CORS and no `withCredentials`: `/api` is proxied by Vite locally and by Vercel in production (DECISIONS §4).

---

## 7. Auth pages

| Page                     | Calls                              | On success                                                              | On error                                                                                                                                                                                              |
| ------------------------ | ---------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/register`              | `POST /auth/register`              | **success** popup "Check your email" → "Go to login" (keeps `redirect`) | 409 → under Email: "Email is already registered". Field errors under fields.                                                                                                                          |
| `/login`                 | `POST /auth/login`                 | `setUser`, go to `safeRedirect(redirect)`                               | 401 → one line above the button: "Invalid email or password". 403 `EMAIL_NOT_VERIFIED` → **info** popup "Activate your account", button **OK** (the API has already emailed a new link: DESIGN §5.2). |
| `/auth/verify/:token`    | `POST /auth/verify/:token` on load | `setUser`, go to `/events`, toast "Account activated"                   | **error** popup "Link expired", button "Back to login"                                                                                                                                                |
| `/forgot-password`       | `POST /auth/password/forgot`       | Always the same **success** popup "Check your email" → "Back to login"  | Only field errors (the API never says whether the email exists).                                                                                                                                      |
| `/password/reset/:token` | `POST /auth/password/reset/:token` | **success** popup "Password changed" → "Log in"                         | 400 → "This link is invalid or has expired" and a link to `/forgot-password`                                                                                                                          |

- **Verify runs once.** The POST is fired from an effect guarded by a ref, so React StrictMode's double effect in development can't use the one-time link twice (the second call would fail and show "Link expired" to a user who just succeeded).
- **Reset password form:** DESIGN §5.5 has a Confirm field; `resetPasswordSchema` has only `password`. The web schema in `features/auth/schemas.ts` extends it with `confirmPassword` and a `refine`; only `password` is sent.
- **Password fields** have a show/hide button (`PasswordField`), `autocomplete="current-password"` on login and `"new-password"` on register and reset, so password managers work.

### Google button

As auth §7, with the hook moved to `features/auth/hooks/useGoogleLogin.ts`:

- Shown on Login and Register only when `VITE_GOOGLE_CLIENT_ID` is set.
- The Google script loads once (`loadGsi.ts`), only on those two pages, so other pages don't download it.
- On success: same as login (`setUser`, `safeRedirect`). On failure: the line under the button from auth §7.

---

## 8. Public events change

### 8.1 Why

Real booking sites let people **look first**. Eventbrite, Luma, Meetup and BookMyShow all show events, search and event pages to anyone, and ask for an account only at the step that needs one: booking. Research on ticket sites backs this up: forcing sign-up before people have even seen what's on is a known reason they leave (Baymard's event ticketing research; ticket platforms report many users quit when asked to sign up early). A shared event link that opens a login wall is also a dead link for whoever receives it.

Our events hold nothing private: name, venue, category, time, price and seats left are what a poster would show.

### 8.2 Who can do what, after the change

| Action                                                                    | Guest | User          | Admin         |
| ------------------------------------------------------------------------- | ----- | ------------- | ------------- |
| List upcoming events (`GET /api/events`)                                  | ✅    | ✅            | ✅            |
| Search events (`GET /api/events/search`)                                  | ✅    | ✅            | ✅            |
| Open one event, upcoming **or started** (`GET /api/events/:id`, group B2) | ✅    | ✅            | ✅            |
| Book tickets (`POST /api/events/:id/book`)                                | 401   | ✅            | ✅ (B3)       |
| My bookings, cancel                                                       | 401   | ✅ (own only) | ✅ (own only) |
| Create, edit, delete, add seats                                           | 401   | 403           | ✅            |

Everyone sees the **same** reply (E9 already says "the same for admins and users"); a guest now joins that.

Lists and search stay **upcoming only** (E9). Only the single-event route also returns started events, so a link shared last week, or the event link on a past booking in My bookings, still opens.

### 8.3 Backend change

`apps/api/src/routes/event.route.ts`:

| Route                 | Before                       | After                                           |
| --------------------- | ---------------------------- | ----------------------------------------------- |
| `GET /`               | `authenticate` (router-wide) | **none**                                        |
| `GET /search`         | `authenticate`               | **none**                                        |
| `POST /`              | `authenticate, requireAdmin` | `authenticate, requireAdmin` (now on the route) |
| `PUT /:id`            | same                         | same, on the route                              |
| `DELETE /:id`         | same                         | same, on the route                              |
| `POST /:id/add-seats` | same                         | same, on the route                              |

- `router.use(authenticate)` is removed; `authenticate` is added **to each locked route**, before `requireAdmin` (which needs `req.role`). Order matters: `authenticate` first, so a guest gets 401, not 403.
- `booking.route.ts` and `auth.route.ts` **do not change**: bookings keep `router.use(authenticate)`.
- No "optional login" middleware: the reply does not depend on who asks.

**Checks that the public reply is safe** (verified in the code on 2026-12-12):

| Check                                 | Where it already holds                                                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only `PublicEvent` fields go out      | `toPublicEvent` in `event.service.ts` picks `id, code, name, venue, category, startsAt, price, seatsAvailable`. `deletedAt` and `createdAt` never leave. |
| Deleted events never appear           | `event.repository.ts` `search` has `deletedAt: null` in its `where`.                                                                                     |
| Started events never appear in lists  | `startsAt: { gt: now }` in the same `where` (E9).                                                                                                        |
| One event: started yes, deleted never | B2's `eventService.get` checks only `deletedAt`, not `startsAt`; a deleted or unknown id is 404 for everyone, admins included.                           |

The tests in 8.4 (and B2's tests in [05](05-build-order-and-testing.md)) pin all four, so a later change can't break them quietly.

**Abuse:** open endpoints can be scraped or hammered. The rate limiter (platform/01) puts a per-IP limit of 300 a minute on these two GETs, like every API route, and stricter ones on login.

### 8.4 Tests

**Red commit** — `test: make event list and search public`:

| Test (in `apps/api/test/api/event.test.ts`)                                                               | Expect                                              |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Logged-out `GET /api/events` returns the upcoming events                                                  | 200, the inserted event's code                      |
| Logged-out `GET /api/events/search?name=rock` returns matches                                             | 200                                                 |
| A logged-out reply has exactly the `PublicEvent` keys                                                     | `Object.keys(item).sort()` equals the 8 keys        |
| A deleted event is not in a logged-out list or search                                                     | not in codes                                        |
| A started event is not in a logged-out list or search (E9 unchanged)                                      | not in codes                                        |
| Logged-out `POST`, `PUT`, `DELETE`, `add-seats` still 401                                                 | 401 (existing `describe.each`, kept)                |
| Normal user on the same four still 403                                                                    | 403 (existing, kept)                                |
| Logged-out `GET /api/bookings/me`, `POST /api/events/:id/book`, `POST /api/bookings/:id/cancel` still 401 | 401 (in `booking.test.ts`, "bookings need a login") |

**Old tests that change:**

| File and lines                                                                                                                                 | Now              | Becomes                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------- |
| `event.test.ts` 88–91: `describe.each(['/api/events', '/api/events/search'])('GET %s needs a login')` → `it('returns 401 when not logged in')` | Expects 401      | Renamed `'GET %s is open to everyone'`; the test expects **200**. This is the test that goes red. |
| Same block, `it('shows the same events to users and admins (E9)')`                                                                             | Users and admins | Adds a guest: `request(app).get(path)` gives the same codes                                       |

Service unit tests don't change: the service never knew about login.

**Green commit** — `feat: open event list and search to everyone`: the route change above. Nothing else.

### 8.5 Frontend side

- `/events` and `/events/:id` sit **outside** `RequireAuth` in the route tree (section 1).
- The top bar for guests: app name, **Events**, then **Log in** (text button) and **Sign up** (primary button) on the right. For users: Events, My bookings, (admins) Manage events, avatar menu.
- **Book** for a guest: the button still says "Book" (hiding it would hide what the site is for). Clicking it goes to `/login?redirect=/events/:id?book=1` (section 5). After login the event page opens with the booking dialog.
- The events API functions work with or without a session: no special case.
- A **started** event opened from a link or from My bookings shows Book turned off, reading "Started" (`seatState` → `started`, [04](04-pages-and-components.md) §5). `?book=1` does nothing for it.
- A **deleted** event's link shows the "Event not found" state with "Browse events".

### 8.6 DECISIONS.md entry (for your review)

To add to DECISIONS.md §6, Events, in **B2's green commit** (when the whole rule is true; B1 builds the list and search part, B2 the single event):

> | E12 | **Anyone can browse.** Listing and searching events (upcoming only, E9) and opening one event (`GET /api/events/:id`) need no login. One event is returned whether it is upcoming or has started, so old shared links and the event links in My Bookings keep working; a started event is shown as started, with booking turned off. A deleted or unknown event is 404. Booking, My Bookings and cancelling need a login; creating, editing, deleting and adding seats need an admin. Every public reply has only the `PublicEvent` fields and never includes a deleted event. |

And in §4 Authentication, after "Every protected request checks the session still exists", add:

> - Event list, search and event details are public (E12); every other route except register, login, verify, forgot/reset, Google, refresh and health needs a login.

### 8.7 Where it goes in the build order

Groups **B1** then **B2**, after the auth pages (W3) and **before** the events page (W4). See [05-build-order-and-testing.md](05-build-order-and-testing.md).

---

## 9. Fixes to existing docs (for you to apply)

You asked for the exact text. Nothing below has been applied; DESIGN.md §6 (toasts) is the only edit already made, as you asked.

### F1. ARCHITECTURE.md — frontend section (clash 1)

Replace everything from `## Frontend (\`apps/web\`)`down to (not including)`## Not planned` with:

> ## Frontend (`apps/web`)
>
> Full plan: [frontend/01-architecture.md](frontend/01-architecture.md). In short:
>
> ```
> page → feature component → feature hook (TanStack Query) → feature api function → lib/http.ts (Axios) → backend
> ```
>
> ```
> apps/web/src/
> ├── app/          router (routes, guards, lazy admin/profile), layouts, providers, error pages
> ├── features/     auth, events, bookings, admin, profile — each with api/, hooks/, components/, pages/, index.ts
> ├── components/   ui/ (shadcn) and common/ (AlertPopup, EmptyState, Pagination…)
> ├── hooks/        usePopup
> ├── lib/          http.ts (Axios + refresh-and-retry), apiError.ts, queryClient.ts
> ├── utils/        format/ — dates, prices (paise → rupees), seats
> ├── constants/    categories, config
> └── test/         MSW server and handlers, factories, render helpers
> ```
>
> ### Rules
>
> - **One hook per API call.** Components call hooks, never Axios.
> - **Features import each other only through `index.ts`**; shared folders never import features. ESLint enforces both.
> - **One Axios instance** in `lib/http.ts`. On a 401 it refreshes once and retries; other requests wait for that refresh; if it fails, the session is cleared.
> - **Zustand holds only the logged-in user** and whether the first session check is done. Server data lives in TanStack Query.
> - **Filters, page, sort and tabs live in the URL.**
> - **Route guards are layout routes in `app/router/routes.tsx`**, not checks inside pages.

### F2. DESIGN.md §4 — top bar and route guards (clash 2)

Replace the heading `### Top bar (every logged-in page)` with `### Top bar (every page except the auth pages)`, and add this line under its first bullet:

> - **Guests** see the app name, **Events**, then **Log in** and **Sign up** on the right. While the session is still loading, the right side shows a small grey circle.

Replace the route guards table with:

> | Route                                                               | Who                | Otherwise                           |
> | ------------------------------------------------------------------- | ------------------ | ----------------------------------- |
> | `/events`, `/events/:id`                                            | Everyone (E12)     | —                                   |
> | `/login`, `/register`, `/forgot-password`, `/password/reset/:token` | Guests             | Logged in → `redirect` or `/events` |
> | `/auth/verify/:token`                                               | Everyone           | —                                   |
> | `/bookings`, `/profile`                                             | Any logged-in user | → `/login?redirect=…`               |
> | `/admin/events`, `/admin/stats`                                     | Admins             | Guests → login; users → `/events`   |
> | `/`                                                                 | Redirect           | → `/events`                         |
> | Anything else                                                       | Not-found page     |                                     |

### F3. DESIGN.md §1, §5.6, §9 — detail page and dark mode (clash 3)

- §1: replace "**Light theme only** for now. shadcn's colour variables make a dark theme easy to add later." with "**Light theme by default**, with a dark theme and a 'system' choice (X4). shadcn's colour variables carry both."
- §5.6, last bullet: replace "The whole card is not a link: only the button acts." with "The whole card opens the event page (`/events/:id`); the **Book** button opens the booking dialog directly. The card is a link with the event name as its text, so screen readers announce it once."
- §9: replace "Dark theme, an event details page, event images, payment screens, and the job-queue dashboard (later, admin only)." with "Event images, payment screens, and the job-queue dashboard (later, admin only). The event page and dark theme are designed in [frontend/04-pages-and-components.md](frontend/04-pages-and-components.md)."

### F4. DECISIONS.md §4 — register no longer logs in (clash 4)

Replace:

> - **Register** creates a normal user and does **not** log in; the frontend calls login right after.

with:

> - **Register** creates a normal user, does **not** log in, and emails an activation link. The frontend shows "Check your email"; the user logs in after activating.

And in §7 Build order, the last line "Only after those work: forgot / reset password, Google sign-in, …" is out of date (both are built). Replace with:

> Forgot / reset password and Google sign-in were built before events. The background job and the rate limiter come after the frontend.

### F5. POPUPS.md and auth §7 — login before activating (clash 5)

- POPUPS.md, "Where to use it" table: replace `| Login before activating the account | \`info\` | Send a new link |`with`| Login before activating the account | \`info\` | OK |`and add a sentence under the table: "The API has already emailed a fresh link when it returns`EMAIL_NOT_VERIFIED`, so the popup only says so."
- Auth §7, "Pages to build" table, `/login` row: replace "On code `EMAIL_NOT_VERIFIED`, offer `resendActivation`" with "On code `EMAIL_NOT_VERIFIED`, show the 'Activate your account' popup; the API has already sent a new link". `resendActivation` stays in `auth.api.ts` for the expired-link card on `/auth/verify/:token`.

### F6. Auth §7 code (clash 6)

Add this note at the top of auth §7, under "Paste these once `apps/web` exists.":

> The final file locations and three changes are in [frontend/02-routing-and-auth.md](../frontend/02-routing-and-auth.md) §6 and [frontend/03-data-layer.md](../frontend/03-data-layer.md):
>
> 1. Files live under `src/features/auth/` (store, api, hooks, google, components) and `src/lib/http.ts`; imports use `@/…`, not `../`.
> 2. `http.ts` does not import the store. It exports `onSessionExpired(callback)`; the auth feature registers `clearSession`, which clears the store **and** the TanStack cache.
> 3. Replies are typed with `ApiEnvelope<T, M>` from `@event-booking/shared` (it has `meta` for pagination), not a local `Envelope<T>`.
> 4. The store also has `status: 'loading' | 'ready'`.

### F7. DESIGN.md §5.5 — reset form confirm field (clash 7)

Add under the §5.5 bullets:

> - "Confirm password" is checked in the browser only (`features/auth/schemas.ts` extends `resetPasswordSchema`); the API receives just `password`.

### F8. DESIGN.md §5.7 — booking dialog opens from two places

Replace the heading `### 5.7 Booking tickets (dialog from the event card)` with `### 5.7 Booking tickets (dialog from the event card or the event page)`.

### F9. DESIGN.md §5.8, §5.9 — toasts (follows the §6 update already made)

- §5.8: replace "After cancelling: the card's badge turns to Cancelled without a full reload; the events list is refreshed too." with "After cancelling: a toast 'Booking cancelled', the card's badge turns to Cancelled without a full reload, and the events list and that event's page are refreshed."
- §5.9, New / edit event: replace "Success → the dialog closes, a short success popup, the table refreshes." with "Success → the dialog closes, a toast 'Event saved', the table refreshes."
- §5.9, Delete: add "Success → toast 'Event deleted'."
