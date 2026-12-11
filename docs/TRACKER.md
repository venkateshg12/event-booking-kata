# Progress Tracker

Where the project stands. Rules live in [DECISIONS.md](DECISIONS.md), structure in [ARCHITECTURE.md](ARCHITECTURE.md), the auth design in [auth/JWT_AUTHENTICATION.md](auth/JWT_AUTHENTICATION.md).

_Last updated: 2026-12-11. Deadline: Sunday 2026-12-13._

---

## How we work

- TDD in groups: **one red commit** with a group's tests, then **one green commit** with the code. Refactor only when really needed.
- I make every design decision and every commit. Claude proposes, challenges, and writes code only after approval.
- Commit messages: a short subject, one line on how AI helped, then `Co-authored-by: Claude <claude@users.noreply.github.com>`.

## Build order

| #   | Step                                          | Status        |
| --- | --------------------------------------------- | ------------- |
| 0   | Monorepo, Docker Postgres, lint, CI, health   | ✅ Done       |
| 1   | Register                                      | ✅ Done       |
| 2   | Login with sessions, `/me`, refresh, logout   | ✅ Done       |
| 3   | Events (rules E1–E11)                         | ⏭️ **Next**   |
| 4   | Bookings (rules B1–B9)                        | ⬜ To do      |
| 5   | Frontend (React, Vite, Tailwind, shadcn/ui)   | ⬜ To do      |
| 6   | Forgot / reset password                       | ⬜ After core |
| 7   | Google sign-in                                | ⬜ After core |
| 8   | Background job (email users on event delete)  | ⬜ After core |
| 9   | Rate limiter (Redis + fallback + breaker)     | ⬜ After core |
| 10  | Deploy (Vercel, Render, Neon), README, report | ⬜ Last       |

## Done so far

**Setup**

- pnpm 11 + Turborepo monorepo: `apps/api`, `packages/shared` (`apps/web` not created yet).
- Docker Compose: Postgres 18.7, dev on port **5440**, test on **5441** (in memory).
- ESLint + Prettier; `prompts/` is excluded from both.
- GitHub Actions: install, lint, format check, typecheck, migrate the test DB, test, build.
- `GET /api/health` → `{ "status": "ok" }`.

**Shared package**

- `registerSchema` (name, email, password 8–72 bytes, confirmPassword), `loginInSchema`, `PublicUser` type.

**API: auth**

- `POST /api/auth/register`: 201, no password in the response, 409 for a duplicate email, `role` from the client ignored.
- `POST /api/auth/login`: same 401 "Invalid email or password" for both wrong cases; creates a session; sets `accessToken` (15 min) and `refreshToken` (30 days, path `/api/auth/refresh`) httpOnly cookies.
- `GET /api/auth/me`: needs a valid token **and** a live session.
- `POST /api/auth/refresh`: rotates the refresh token; a reused old token deletes the session (10-second grace for two tabs).
- `POST /api/auth/logout`: deletes the session, clears cookies, always 200.
- Response envelope `{ status, data, meta, errors }`; `errorHandler` and `notFound`.
- `server.ts` stops at startup if the database is unreachable, and shuts down gracefully.

**Database (Prisma 7.10.1):** `User`, `Session`.

**Tests:** 39 API (unit + Supertest) and 9 shared, all passing.

## Next: events

Red group first, following rules **E1–E11** in DECISIONS.md:

- `Event` model: code (unique, uppercase), name, venue, category, start time, price in **paise**, seats available, soft delete.
- `requireAdmin` middleware; admin from a seed script.
- Shared schemas: create, update, search, add-seats.
- `POST/PUT/DELETE /api/events`, `GET /api/events` (upcoming only, 12 per page), `GET /api/events/search`, `POST /api/events/:id/add-seats`.

## Run it locally

```bash
docker compose up -d --wait      # dev and test databases
cp .env.example .env             # then fill JWT_SECRET and JWT_REFRESH_SECRET (openssl rand -hex 32)
pnpm install
cd apps/api && pnpm db:migrate && cd ../..
pnpm test                        # the test DB is in memory: after restarting Docker, run
                                 # DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
pnpm --filter @event-booking/api dev
```

## Things to remember

- pnpm 11 reads settings from `pnpm-workspace.yaml`, not `.npmrc`. Native builds must be listed under `allowBuilds`.
- pnpm blocks packages released in the last day; pick the previous version instead of adding an exception.
- TypeScript is pinned to **6.0.3** (typescript-eslint needs < 6.1). TS 6 defaults `types` to `[]`.
- Prisma's npm `latest` is an 8.x release candidate; this project uses the **7.10.1** API.
- Deleted events' codes stay reserved; seats change only by booking, cancelling and add-seats.
