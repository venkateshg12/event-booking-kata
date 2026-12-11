# Progress Tracker

Where the project stands. Rules live in [DECISIONS.md](DECISIONS.md), structure in [ARCHITECTURE.md](ARCHITECTURE.md), the auth design in [auth/JWT_AUTHENTICATION.md](auth/JWT_AUTHENTICATION.md), the frontend's look in [DESIGN.md](DESIGN.md) and popups in [POPUPS.md](POPUPS.md).

_Last updated: 2026-12-11. Deadline: Sunday 2026-12-13._

---

## How we work

- TDD in groups: **one red commit** with a group's tests, then **one green commit** with the code. Refactor only when really needed.
- I make every design decision and every commit. Claude proposes, challenges, and writes code only after approval.
- Commit messages: a short subject, one line on how AI helped, then `Co-authored-by: Claude <claude@users.noreply.github.com>`.

## Build order

| #   | Step                                          | Status                          |
| --- | --------------------------------------------- | ------------------------------- |
| 0   | Monorepo, Docker Postgres, lint, CI, health   | ✅ Done                         |
| 1   | Register                                      | ✅ Done                         |
| 2   | Login with sessions, `/me`, refresh, logout   | ✅ Done                         |
| 3   | Events (rules E1–E11)                         | ✅ Done                         |
| 4   | Bookings (rules B1–B9)                        | ✅ Done                         |
| 5   | Frontend (React, Vite, Tailwind, shadcn/ui)   | ⏭️ **Next**                     |
| 6   | Forgot / reset password                       | ✅ API done, pages with step 5  |
| 7   | Google sign-in                                | ✅ API done, button with step 5 |
| 8   | Background job (email users on event delete)  | ⬜ After core                   |
| 9   | Rate limiter (Redis + fallback + breaker)     | ⬜ After core                   |
| 10  | Deploy (Vercel, Render, Neon), README, report | ⬜ Last                         |

Steps 6 and 7 were moved ahead of events, together with email activation, so the auth files were finished before event code was added.

## Done so far

**Setup**

- pnpm 11 + Turborepo monorepo: `apps/api`, `packages/shared` (`apps/web` not created yet).
- Docker Compose: Postgres 18.7, dev on port **5440**, test on **5441** (in memory).
- ESLint + Prettier; `prompts/` is excluded from both.
- GitHub Actions: install, lint, format check, typecheck, migrate the test DB, test, build.
- `GET /api/health` → `{ "status": "ok" }`.

**Shared package**

- Auth: `registerSchema`, `loginInSchema`, `emailSchema`, `resetPasswordSchema`, `googleAuthSchema`, `PublicUser`.
- Events: `createEventSchema`, `updateEventSchema` (no seats), `addSeatsSchema`, `searchEventsSchema`, `PublicEvent`, `EVENT_CATEGORIES`.
- Bookings: `bookTicketsSchema` (1 to 7 tickets), `myBookingsSchema` (tabs), `PublicBooking`.

**API: auth** (`/api/auth`)

- `register`: 201, emails an activation link, 409 for a duplicate email (also when two sign-ups race), `role` from the client ignored.
- `login`: same 401 for a wrong email or password; 403 `EMAIL_NOT_VERIFIED` (and a fresh link) before activation; session + httpOnly cookies.
- `verify/:token`, `verify/resend`, `password/forgot`, `password/reset/:token`: hashed one-time links, 10 minutes; reset logs out every device; same reply for unknown emails.
- `google`: signs in or signs up with a Google ID token checked on the server.
- `me`, `refresh` (rotation, 10-second grace for two tabs), `logout`.
- Email through the Gmail API when configured, otherwise printed in the terminal.

**API: events** (`/api/events`, login required; changes need `requireAdmin`)

- `GET /` (upcoming only, earliest first, 12 per page) and `GET /search` (name, venue, category, date and price ranges).
- `POST /`, `PUT /:id` (cannot change seats), `DELETE /:id` (soft delete, cancels confirmed bookings), `POST /:id/add-seats`.
- Codes are uppercase and unique forever (409, also when two requests race). Started events cannot be changed (409).

**API: bookings** (`/api/bookings`, login required, users and admins)

- `POST /` books 1 to 7 tickets; total = price at booking time × tickets. One transaction with a conditional update, so two people can't both get the last seats.
- `POST /:id/cancel`: own bookings only (403 otherwise), before the event starts, once; seats come back once even when two cancels race.
- `GET /?tab=all|upcoming|past|cancelled`, newest first, with the event's details.

**Admin:** `pnpm --filter @event-booking/api db:seed` creates a **verified** admin from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Safe to run again.

**Database (Prisma 7.10.1):** `User`, `Session`, `VerificationLink`, `Event`, `Booking`.

**Tests:** 178 API (unit + Supertest) and 67 shared, all passing.

## Next: frontend

Follow [DESIGN.md](DESIGN.md): create `apps/web`, then the auth pages, the events page with search, the booking dialog, My bookings, and admin event management. The auth parts of section 7 of the auth design (Axios refresh-and-retry, auth store, Google button) go in at the same time.

## Run it locally

```bash
docker compose up -d --wait      # dev and test databases
cp .env.example .env             # then fill JWT_SECRET and JWT_REFRESH_SECRET (openssl rand -hex 32),
                                 # ADMIN_EMAIL and ADMIN_PASSWORD; Google/Gmail values are optional
pnpm install
cd apps/api && pnpm db:migrate && pnpm db:seed && cd ../..
pnpm test                        # the test DB is in memory: after restarting Docker, run
                                 # DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
pnpm --filter @event-booking/api dev
```

## Things to remember

- pnpm 11 reads settings from `pnpm-workspace.yaml`, not `.npmrc`. Native builds must be listed under `allowBuilds`.
- pnpm blocks packages released in the last day; pick the previous version instead of adding an exception.
- TypeScript is pinned to **6.0.3** (typescript-eslint needs < 6.1). TS 6 defaults `types` to `[]`.
- Prisma's npm `latest` is an 8.x release candidate; this project uses the **7.10.1** API.
- `prisma migrate dev` needs an interactive terminal. Elsewhere, write the migration with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` and apply it with `db:deploy`.
- Express 5 sends errors from async handlers to `errorHandler` by itself, so there is no `catchError` wrapper.
- Deleted events' codes stay reserved; seats change only by booking, cancelling and add-seats.
- Accounts made before activation existed are "not activated"; logging in emails them a link.
