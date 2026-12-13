# Frontend architecture

The stack, the folder layout of `apps/web`, and the rules that keep it tidy as it grows.
The other frontend files: [routing and auth](routing-and-auth.md), [data layer](data-layer.md), [pages and components](pages-and-components.md), [build order and testing](build-plan.md).
The look of every screen is in [design.md](../design.md).

_Written: 2026-12-12. Versions checked on npm the same day._

---

## 1. Goals

| Goal                | What it means here                                                               |
| ------------------- | -------------------------------------------------------------------------------- |
| Easy to find code   | Everything for one feature (events, bookings, admin…) sits in one folder.        |
| Easy to change      | A feature's insides can change without touching other features.                  |
| Easy to grow        | A new feature is a new folder and one line in the router. Nothing else moves.    |
| One source of truth | Input rules and response types come from `packages/shared`, never retyped.       |
| Fast for guests     | Guests download only public pages. Admin and profile code load only when needed. |

---

## 2. Stack

Every version below was checked on npm on 2026-12-12. Install with exact versions (`saveExact: true` is already set in `pnpm-workspace.yaml`).
pnpm blocks a release younger than one day: if one of these is blocked on install day, take the version before it (the same rule as the backend).

### Runtime

| Package                            | Version | Why this one                                                                                                                                                                                                  |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react`, `react-dom`               | 19.3.1  | Required by the brief. React Router 8 needs ≥ 19.2.7.                                                                                                                                                         |
| `react-router`                     | 8.5.4   | The current major. **Data mode** (`createBrowserRouter`) gives lazy routes, error boundaries and scroll restoration. `RouterProvider` is imported from `react-router/dom`. Needs Node ≥ 22.22 (we run 22.23). |
| `@tanstack/react-query`            | 5.108.7 | All server data: caching, loading and error states, reloading after changes (decided in DECISIONS §1).                                                                                                        |
| `zustand`                          | 5.1.0   | Only the logged-in user. Small, and readable outside React (the Axios interceptor needs that).                                                                                                                |
| `axios`                            | 1.22.0  | Interceptors make the refresh-and-retry queue simple (auth §7).                                                                                                                                               |
| `zod`                              | 4.6.7   | Same version as `packages/shared`, so the schemas are the same objects.                                                                                                                                       |
| `react-hook-form`                  | 7.93.0  | Forms without a re-render on every key press.                                                                                                                                                                 |
| `@hookform/resolvers`              | 7.0.13  | `zodResolver` connects the shared Zod schemas to forms. (7.0.14 came out today, so pnpm would block it.)                                                                                                      |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5   | Required by the brief. The Vite plugin is what Tailwind recommends for Vite.                                                                                                                                  |
| shadcn/ui (CLI `shadcn` 4.24.1)    | —       | Accessible components copied into our code (Radix underneath), so we own and can change them.                                                                                                                 |
| `sonner`                           | 2.0.8   | Toasts for small successes, the toast shadcn uses.                                                                                                                                                            |
| `lucide-react`                     | 1.90.0  | Icons; already used in design.md §6.                                                                                                                                                                          |
| `@fontsource-variable/inter`       | 5.3.1   | The Inter font from design.md, served by us, not by a font website.                                                                                                                                           |

### Build and tests

| Package                                         | Version                 | Job                                                                                        |
| ----------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `vite`                                          | 8.4.2                   | Dev server and build. `@vitejs/plugin-react` 6.3.1 needs Vite 8.                           |
| `@vitejs/plugin-react`                          | 6.3.1                   | React support for Vite.                                                                    |
| `typescript`                                    | 6.0.3                   | Pinned for the whole repo (see TRACKER "Things to remember").                              |
| `vitest`                                        | 5.1.2                   | Same runner as the API and shared package.                                                 |
| `jsdom`                                         | 31.2.0                  | A browser-like page for component tests.                                                   |
| `@testing-library/react`, `/dom`, `/user-event` | 16.3.3, 10.4.2, 14.6.15 | Test components the way a user uses them.                                                  |
| `@testing-library/jest-dom`                     | 8.0.0                   | Matchers like `toBeVisible`. Supports Vitest 5; import `@testing-library/jest-dom/vitest`. |
| `msw`                                           | 3.0.10                  | Fakes the API in component tests (see note below).                                         |
| `@playwright/test`                              | 1.66.0                  | End-to-end tests in a real browser.                                                        |
| `@axe-core/playwright`                          | 4.14.1                  | Accessibility checks inside the end-to-end tests.                                          |

> **MSW 3 note (checked in the published 3.0.10 package):** the option that used to be `onUnhandledRequest` is now **`onUnhandledFrame`**, with the values `'bypass' | 'warn' | 'error'`. `onUnhandledRequest` no longer exists. Older guides online still show the old name.

### Not used, and why

| Left out                    | Why                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Redux                       | TanStack Query, Zustand and the URL already cover all state (DECISIONS §1).                                   |
| Next.js / SSR               | The brief asks for React + Vite. The app is behind one origin on Vercel; no server rendering needed.          |
| React Router framework mode | Brings its own build plugin and file routing. Data mode gives what we need with plain Vite.                   |
| React Compiler              | Optional with plugin-react 6. Not needed for an app this size; can be switched on later without code changes. |
| A boundaries ESLint plugin  | ESLint's own `no-restricted-imports` covers our two import rules (section 6) with no extra package.           |

---

## 3. How a request flows

```
page  →  feature component  →  feature hook (TanStack Query)  →  feature api function  →  lib/http.ts (Axios)  →  /api
```

| Layer             | Does                                                               | Must not                                                             |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| **Page**          | Reads URL params, puts components together, owns the page's popup. | Call Axios, hold server data in `useState`.                          |
| **Component**     | Shows data, raises events (`onBook`, `onCancel`).                  | Call Axios. Know about URLs it doesn't own.                          |
| **Hook**          | One hook per API call. Query keys, reloading after changes.        | Render anything.                                                     |
| **API function**  | One function per endpoint. Unwraps the envelope, returns `data`.   | Know about React.                                                    |
| **`lib/http.ts`** | The one Axios instance, refresh-and-retry.                         | Import any feature (section 6 explains how it still logs users out). |

---

## 4. Folder structure

```
apps/web/
├── index.html                  sets <html lang="en">; small theme script (X4)
├── vite.config.ts              React + Tailwind plugins, @ alias, /api proxy to localhost:4000
├── vitest.config.ts            jsdom, setup file, @ alias
├── playwright.config.ts        starts API + web, runs e2e/
├── vercel.json                 forwards /api/* to the API on Render; all other paths → index.html
├── components.json             shadcn/ui settings (aliases point into src/components/ui)
├── tsconfig.json               "paths": { "@/*": ["./src/*"] } — no baseUrl (see note)
├── e2e/                        Playwright tests, one file per user flow
└── src/
    ├── main.tsx                starts the session check, renders <AppProviders><RouterProvider/></AppProviders>
    ├── styles/
    │   └── index.css           @import "tailwindcss"; shadcn colour variables from DESIGN §2
    │
    ├── app/                    wiring only: no business logic
    │   ├── providers/          AppProviders.tsx (QueryClientProvider), ThemeProvider.tsx (X4)
    │   ├── router/
    │   │   ├── routes.tsx      every route, its guard, lazy imports (tests render these in a memory router)
    │   │   ├── router.tsx      only createBrowserRouter(routes), made once
    │   │   ├── paths.ts        path builders: paths.event(id), paths.login({ redirect })
    │   │   └── guards/         RequireAuth.tsx, RequireAdmin.tsx, GuestOnly.tsx
    │   ├── layouts/            AppLayout.tsx (top bar + <Outlet/>), AuthLayout.tsx (centred card)
    │   └── errors/             RouteErrorBoundary.tsx, NotFoundPage.tsx, AdminsOnlyPage.tsx
    │
    ├── features/               one folder per feature
    │   ├── auth/
    │   │   ├── api/            auth.api.ts (no keys: the user lives in Zustand)
    │   │   ├── hooks/          useAuthMutations.ts (useLogin, useRegister, useVerifyEmail, useForgotPassword,
    │   │   │                   useResetPassword, useGoogleLogin), useLogout.ts
    │   │   ├── components/     AuthCard, GoogleSignInButton, UserMenu
    │   │   ├── pages/          LoginPage, RegisterPage, VerifyEmailPage, ForgotPasswordPage, ResetPasswordPage
    │   │   ├── store/          auth.store.ts (user + session status)
    │   │   ├── session/        session.ts (loadSession, clearSession), safeRedirect.ts
    │   │   ├── google/         loadGsi.ts, google.d.ts
    │   │   ├── schemas.ts      web-only form schemas (reset form adds confirmPassword)
    │   │   └── index.ts        the feature's public exports
    │   ├── events/
    │   │   ├── api/            events.api.ts, events.queries.ts (key + fetch function)
    │   │   ├── hooks/          useEvents, useEvent
    │   │   ├── components/     EventCard, EventGrid, DateTile,
    │   │   │                   SeatsBadge, BookingPanel, EventActions, ShareButton (X3),
    │   │   │                   EventDescription (X8)
    │   │   ├── pages/          EventsPage, EventDetailPage
    │   │   ├── utils/          seatState.ts
    │   │   └── index.ts
    │   ├── bookings/
    │   │   ├── api/            bookings.api.ts, bookings.queries.ts (from W6)
    │   │   ├── hooks/          useBookTickets, useMyBookings, useCancelBooking
    │   │   ├── components/     BookingDialog, TicketStepper, PriceSummary, BookingCard, BookingTabs, LoadMore (X10),
    │   │   │                   BookingStatusBadge
    │   │   ├── pages/          MyBookingsPage
    │   │   └── index.ts
    │   ├── admin/              loaded lazily (section 7)
    │   │   ├── api/            admin.api.ts, admin.queries.ts
    │   │   ├── hooks/          useAdminEvents, useCreateEvent, useUpdateEvent, useDeleteEvent,
    │   │   │                   useAddSeats, useAdminStats (X6), useAdminTab (X9)
    │   │   ├── components/     EventTable, EventRowCards, EventFormDialog, DescriptionField (X8), AddSeatsDialog,
    │   │   │                   StatTiles, StatsTable, FillBar, StatsSkeleton (X6), AdminTabs (X9)
    │   │   ├── pages/          ManageEventsPage, AdminStatsPage (X6)
    │   │   ├── schemas.ts      the event form in rupees and local time → createEventSchema
    │   │   └── index.ts
    │   └── profile/            (X5) loaded lazily
    │       ├── api/, hooks/    useUpdateName, useChangePassword
    │       ├── components/     ProfileDetails, NameForm, ChangePasswordForm, ProfileCard
    │       └── pages/          ProfilePage
    │
    ├── components/             used by two or more features, no feature knowledge
    │   ├── ui/                 shadcn/ui components (generated; edited only to change the look)
    │   ├── filters/            EventFilters, CategoryChips (events page and admin table)
    │   └── common/             AlertPopup, EmptyState, ErrorState, Pagination, PageHeader,
    │                           DebouncedInput, Splash, SkeletonGrid, ThemeToggle (X4), AddToCalendar (X3),
    │                           FormField, FormAlert, PasswordInput, SubmitButton (auth and profile forms)
    ├── hooks/                  usePopup, useEventFilters (events page and admin table share it), useRerenderOnNewDay,
    │                           useClockAtStarts ("now" that moves on when an event starts), useTheme
    ├── lib/                    http.ts, apiError.ts, queryClient.ts, utils.ts (shadcn's cn)
    │   └── queryKeys/          events.ts, bookings.ts (admin.ts in X6): plain key arrays every feature may use
    ├── utils/
    │   ├── format/             price.ts, date.ts, seats.ts — the only place values are formatted
    │   ├── calendar/           ics.ts (the .ics file and the Google Calendar link)
    │   └── events/             filtersToQuery.ts, parseFilters.ts, categories.ts, quickFilters.ts
    ├── constants/              config.ts (VITE_ variables, page size), calendar.ts
    └── test/                   setup.ts, server.ts (MSW), handlers/, factories/, renderWithProviders.tsx
```

> **TypeScript 6 note (checked with our tsc 6.0.3):** `baseUrl` now fails with error TS5101 ("deprecated and will stop functioning in TypeScript 7.0"). shadcn's Vite guide still shows `baseUrl`; leave it out. `paths` alone works, relative to the tsconfig file.
> TS 6 also defaults `types` to `[]`, so `tsconfig.json` lists `"types": ["vite/client"]`.

### What goes where

| If the code…                                                    | It goes in                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------- |
| Belongs to one feature                                          | `features/<feature>/`                                       |
| Is used by two features and knows nothing about either          | `components/common`, `hooks`, `utils`                       |
| Talks to the network for everyone (Axios, query client, errors) | `lib/`                                                      |
| Wires the app together (routes, layouts, providers)             | `app/`                                                      |
| Is an input rule or a response type the API also uses           | `packages/shared` — never in `apps/web`                     |
| Is a form rule only the browser needs (confirm password)        | `features/<feature>/schemas.ts`, built on the shared schema |

Code starts **inside** its feature. It moves to a shared folder only when a second feature needs it, and only if it has no feature knowledge left in it.

---

## 5. Naming

| Thing            | Rule                                                 | Example                         |
| ---------------- | ---------------------------------------------------- | ------------------------------- |
| Component file   | `PascalCase.tsx`, one component                      | `EventCard.tsx`                 |
| Page             | ends with `Page`                                     | `EventDetailPage.tsx`           |
| Hook             | `useX.ts`, one hook                                  | `useBookTickets.ts`             |
| API file         | `<feature>.api.ts`                                   | `bookings.api.ts`               |
| Query keys       | `lib/queryKeys/<name>.ts`, object `xKeys`            | `eventKeys.detail(id)`          |
| Query options    | `features/<name>/api/<name>.queries.ts`, `xQueries`  | `eventQueries.detail(id)`       |
| Store            | `<name>.store.ts`, hook `useXStore`                  | `useAuthStore`                  |
| Plain functions  | `camelCase.ts`                                       | `seatState.ts`, `formatPrice`   |
| Tests            | next to the file, `*.test.ts(x)`                     | `EventCard.test.tsx`            |
| End-to-end tests | `e2e/<flow>.spec.ts`                                 | `e2e/book-and-cancel.spec.ts`   |
| Imports          | always `@/…` across folders, `./…` inside one folder | `@/lib/http`, `./TicketStepper` |

Event handler props start with `on` (`onBook`); the functions that handle them start with `handle` (`handleBook`).

---

## 6. Import rules

```
app  ──►  features  ──►  components / hooks / lib / utils / constants  ──►  packages/shared
               │
               └──► another feature, only through its index.ts
```

1. **Nothing imports "upwards".** `components`, `hooks`, `lib`, `utils` and `constants` never import from `features` or `app`. Features never import from `app`, except `app/router/paths.ts` for links.
2. **Features talk only through `index.ts`.** `bookings` may import `DateTile` from `@/features/events`, never from `@/features/events/components/DateTile`.
3. **No two features import each other.** Query keys are the usual reason they would (booking a ticket reloads events; editing an event reloads bookings), so they are plain arrays in `lib/queryKeys/`, which both sides import. The one allowed direction between `events` and `bookings` is `events` → `bookings` (an event card opens `BookingDialog`); `bookings` gets what it needs through props (`closedReason`, the latest `event`).

Both are checked by ESLint's built-in `no-restricted-imports`, so a mistake fails `pnpm lint` in CI instead of being found in review:

```js
// in eslint.config.mjs, for apps/web/src/**
'no-restricted-imports': ['error', { patterns: [
  { group: ['@/features/*/*'], message: 'Import a feature through its index.ts' },
]}],
// and for apps/web/src/{components,hooks,lib,utils,constants}/**
'no-restricted-imports': ['error', { patterns: [
  { group: ['@/features/*', '@/app/*'], message: 'Shared code must not depend on features or app' },
]}],
```

**How `lib/http.ts` logs the user out without importing `features/auth`:** auth §7 has `http.ts` import the auth store directly, which would break rule 1. Instead `http.ts` exports `onSessionExpired(callback)`; `features/auth/session/loadSession.ts` registers `clearSession` with it at start. The dependency points the right way and `http.ts` stays testable alone. (Listed as fix F6 in [routing-and-auth.md](routing-and-auth.md).)

---

## 7. Code-splitting

Guests should not download admin code. The router loads these routes **lazily**, so Vite puts each in its own file:

| Route                    | Loaded             | Why                                              |
| ------------------------ | ------------------ | ------------------------------------------------ |
| `/events`, `/events/:id` | In the main bundle | The first page most people see. Must be instant. |
| Auth pages               | **Lazy**           | Most visits never open them.                     |
| `/bookings`              | In the main bundle | Opened by most logged-in users.                  |
| `/admin/*`               | **Lazy**           | Only admins need it.                             |
| `/profile` (X5)          | **Lazy**           | Opened rarely.                                   |

**Libraries have their own files** (`vite.config.ts`, Rolldown's `codeSplitting` groups): `react` (with react-router), `ui` (Radix, sonner, icons, class helpers), `data` (TanStack, Axios, Zustand) and `zod`. A first visit downloads about as much as before (229 kB gzip, against 227 as one file), but no file is over 500 kB, and a change to the app's own code leaves those four files cached. `bundle/bundle.test.ts` builds the app and checks this.

React Router 8 data mode (checked in its docs):

```tsx
// app/router/routes.tsx
{
  path: 'admin/events',
  lazy: () => import('@/features/admin/pages/ManageEventsPage'), // the module exports `Component`
}
```

Each lazy page module exports `Component` (and `ErrorBoundary` if it has its own). While the file downloads, the router keeps the old page on screen; the top bar shows a thin progress bar from `useNavigation().state === 'loading'`.

> Lazy routes import a page file directly, the one exception to "import a feature through its index.ts". The lint rule allows `@/features/*/pages/*` inside `app/router/routes.tsx` only.

Other performance rules:

- Skeletons shaped like the content, never a full-page spinner (DESIGN §5).
- The next page of events is fetched ahead of time ([data-layer.md](data-layer.md)).
- Hovering or focusing an event card starts loading that event's details (`prefetchQuery`), so the detail page usually opens with data already there.
- No images to optimise: events have none (DESIGN §1).

---

## 8. Using `packages/shared`

| From shared                                                             | Used for                                                                                                                             |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `registerSchema`, `loginInSchema`, `emailSchema`, `resetPasswordSchema` | Auth forms through `zodResolver`, so the browser checks the same rules as the API.                                                   |
| `createEventSchema`, `updateEventSchema`, `addSeatsSchema`              | The admin forms. The form schema in `features/admin/schemas.ts` takes rupees and local time, then `.pipe()`s into the shared schema. |
| `searchEventsSchema`, `EVENT_CATEGORIES`                                | Reading filters from the URL; the category chips.                                                                                    |
| `bookTicketsSchema`, `MAX_TICKETS`, `BOOKING_TABS`                      | The ticket stepper's limit; the My bookings tabs.                                                                                    |
| `PublicUser`, `PublicEvent`, `PublicBooking`                            | The types every API function returns.                                                                                                |
| `ApiEnvelope`, `ApiErrorItem`, `PageMeta` (**new**, see below)          | Typing replies in `lib/http.ts` and `api/` files.                                                                                    |

**One small move into shared (part of group W1):** the envelope type now lives only in `apps/api/src/utils/api/apiEnvelope.ts`, and pagination `meta` has no type. W1 moves `ApiEnvelope` and `ApiError` (renamed `ApiErrorItem` in shared, to avoid clashing with the web's `ApiError` class) into `packages/shared/src/api.ts`, adds `PageMeta = { page, pageSize, total, totalPages }`, and the API imports them from there. A refactor with no behaviour change: all 178 API tests stay green.

**Forms and transforms:** shared schemas transform values (codes to uppercase, ISO text to `Date`). With Zod 4 the form type and the submitted type differ, so forms use `useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>` (from the `@hookform/resolvers` docs).

---

## 9. How it grows

Adding a feature never means moving existing code. Example: **X6 admin stats**.

| Step | Change                                                                            |
| ---- | --------------------------------------------------------------------------------- |
| 1    | Backend group: endpoint + shared response type `AdminEventStats`.                 |
| 2    | `features/admin/api/admin.api.ts`: one new function `getAdminStats`.              |
| 3    | `lib/queryKeys/admin.ts`: one new key `adminKeys.stats()`.                        |
| 4    | `features/admin/hooks/useAdminStats.ts`: one new hook.                            |
| 5    | `features/admin/pages/AdminStatsPage.tsx` + `components/StatTiles.tsx`.           |
| 6    | `routes.tsx`: one lazy route; top bar: one admin link.                            |
| 7    | Booking and cancel hooks add `adminKeys.all` to what they reload (one line each). |

A bigger new area (say "venues") gets its own `features/venues/` with the same five folders. If a feature grows past roughly 15 components, split its `components/` into sub-folders by screen, still inside the feature.

---

## 10. Environment variables

| Variable                | Where           | Used for                                                             |
| ----------------------- | --------------- | -------------------------------------------------------------------- |
| `VITE_GOOGLE_CLIENT_ID` | `apps/web/.env` | The Google button. Not set → the button is hidden (auth §7).         |
| `VITE_API_PROXY_TARGET` | `apps/web/.env` | Where Vite forwards `/api` locally. Default `http://localhost:4000`. |

Only `VITE_` variables reach the browser, so no secret can be put there by mistake. `constants/config.ts` reads them in one place.
