<div align="center">

<img src="apps/web/public/favicon.svg" alt="Seatwise logo: a ticket with a tick" width="72">

# Seatwise

Event ticket booking for people who want a seat and organisers who must never sell one twice.

[![CI](https://github.com/venkateshg12/event-booking-kata/actions/workflows/ci.yml/badge.svg)](https://github.com/venkateshg12/event-booking-kata/actions/workflows/ci.yml)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178c6)
![React 19](https://img.shields.io/badge/React-19-149eca)
![Express 5](https://img.shields.io/badge/Express-5-333333)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-336791)

[Docs](docs/README.md) · [Architecture](docs/architecture.md) · [Test report](docs/test-report.md) · [Report a bug](https://github.com/venkateshg12/event-booking-kata/issues)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/events-dark.png">
  <img src="docs/images/events.png" alt="The list of upcoming events with search, filters and a card per event showing date, venue, price and seats left" width="820">
</picture>

</div>

- [Overview](#overview)
- [Features](#features)
- [Screens](#screens)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Engineering decisions](#engineering-decisions)
- [Getting started](#getting-started)
- [API](#api)
- [Testing](#testing)
- [How it was built](#how-it-was-built)
- [Security and performance](#security-and-performance)
- [Known limitations and next steps](#known-limitations-and-next-steps)

## Overview

Selling seats is simple until two people ask for the last one at the same moment, a click is sent twice, or a confirmation email is lost because a server restarted. Seatwise is a booking app built around those cases: visitors browse events, signed-in users book up to 7 tickets at a time and cancel before the event starts, and admins run the events and see their sales.

It is an Incubyte test-driven development kata, written for an internship assessment. It is a web app and a REST API in one TypeScript repository. There is no payment step and it is not deployed.

## Features

**Visitors**

- Browse upcoming events without an account, and filter by name, venue, category, date and price.
- Sort by date, price or name, and keep the whole search in a link that can be shared.
- See how many seats are left, when an event is selling fast and when it is sold out.

**Users**

- Book 1 to 7 tickets and see the total before confirming.
- A double click or a retry after a lost reply books once, not twice.
- See bookings under All, Upcoming, Past and Cancelled, and cancel before the event starts.
- Get an email when a booking is made or cancelled, and when an organiser cancels an event.
- Add an event to Google Calendar, Apple Calendar or Outlook.
- Sign up with email or Google, reset a forgotten password and change the name or password.
- Use the site in light or dark, on a phone or a desktop.

**Admins**

- Create, edit and delete events, and add seats to them.
- See tickets sold, revenue and how full each event is, for upcoming and past events.
- Watch and retry background email jobs from a dashboard.

## Screens

| Event page                                                                                                                                  | Booking                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| ![Rock Night's page with date, venue, description, share and calendar buttons and a booking panel](docs/images/event-detail.png)            | ![Booking dialog with a ticket stepper, the price per ticket and the total](docs/images/booking.png)                                       |
| **My bookings**                                                                                                                             | **Manage events (admin)**                                                                                                                  |
| ![A user's bookings with status badges, calendar and cancel buttons](docs/images/my-bookings.png)                                           | ![Admin table of events with code, category, start, price, seats left and seats sold](docs/images/admin-events.png)                        |
| **Stats (admin)**                                                                                                                           | **On a phone**                                                                                                                             |
| ![Totals for upcoming events, tickets sold, revenue and average fill, above a table with a fill bar per event](docs/images/admin-stats.png) | <img src="docs/images/events-phone.png" alt="The event list on a phone-sized screen, with a menu button and one card per row" width="260"> |

The data in these pictures comes from the demo seed, with made-up bookings.

## Tech stack

| Layer            | Technology                                         | Why                                                                       |
| ---------------- | -------------------------------------------------- | ------------------------------------------------------------------------- |
| API              | Node.js, TypeScript, Express 5                     | The language I know best, so I can explain every layer                    |
| Database         | PostgreSQL 18                                      | Tests run on the same database as development, never SQLite               |
| Data access      | Prisma 7                                           | Typed models and migrations                                               |
| Validation       | Zod 4 in `packages/shared`                         | Each input rule is written once, for both the API and the web app         |
| Sign-in          | JWTs in httpOnly cookies, sessions in the database | Page scripts can't read the tokens, and logout takes effect at once       |
| Web app          | React 19, Vite, Tailwind CSS, shadcn/ui            | Required by the brief, with accessible components                         |
| Server data      | TanStack Query                                     | Caching and loading and error states                                      |
| Client data      | Zustand                                            | Holds only the signed-in user                                             |
| Jobs             | A transactional outbox and BullMQ on Redis         | Booking emails are never lost and are retried                             |
| Cache and limits | Redis                                              | Optional: the app keeps working without it                                |
| Tests            | Vitest, Supertest, MSW, Playwright                 | One unit test runner across the repo, and a real browser for the journeys |

## Architecture

```mermaid
flowchart LR
  browser["Browser: React app"] -->|"/api/*"| api["Express API"]
  api --> db[("PostgreSQL")]
  api --> redis[("Redis: limits and queues")]
  api --> cache[("Redis: cache")]
  db -->|"outbox rows"| relay["Relay"]
  relay --> redis
  redis --> worker["Email worker"]
  worker --> gmail["Gmail API"]
  api --> google["Google sign-in"]
```

The relay and the worker run inside the API process by default, or on their own with `pnpm --filter @event-booking/api worker`. The web app only calls `/api` on its own origin (Vite forwards it in development), so there is no CORS.

### Booking a ticket

There is no seat hold and no payment: a booking takes its seats in one database transaction.

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web app
  participant A as API
  participant D as PostgreSQL
  participant J as Email worker
  U->>W: Choose tickets and confirm
  W->>A: POST /api/events/:id/book with Idempotency-Key
  A->>A: Check session, limit and input
  A->>D: BEGIN, insert booking and outbox row
  A->>D: Take n seats only where at least n are left
  alt Seats taken
    A->>D: COMMIT
    A-->>W: 201 with the booking
    D-->>J: Relay queues the outbox row
    J-->>U: Confirmation email
  else Sold out, started or deleted
    A->>D: ROLLBACK
    A-->>W: 409 or 404 with a message
  end
```

### Data

```mermaid
erDiagram
  User ||--o{ Session : has
  User ||--o{ VerificationLink : has
  User ||--o{ Booking : makes
  Event ||--o{ Booking : has
  User {
    string email UK
    string passwordHash
    enum role
  }
  Event {
    string code UK
    int price
    int seatsAvailable
    datetime deletedAt
  }
  Booking {
    int tickets
    int totalPrice
    enum status
    string idempotencyKey
  }
  OutboxMessage {
    string type
    json payload
    enum status
  }
  SentEmail {
    string key PK
  }
```

Prices are whole numbers of paise. The database also checks that seats, prices, tickets and totals stay in range.

### Where to find things

```
apps/api/src/
  routes/          URLs and their middleware
  controllers/     input validation and replies
  services/        business rules (booking.service.ts)
  repositories/    the only code that uses Prisma (booking.repository.ts)
  jobs/            outbox relay, queues, workers, email jobs
  middleware/      sign-in, rate limits, errors, security headers
  utils/           cache, rate limiter, circuit breaker, email, auth
apps/api/prisma/   schema and migrations
apps/web/src/
  app/             router, guards, layouts
  features/        auth, events, bookings, admin, profile
  components/      shared and shadcn/ui components
  lib/             HTTP client with refresh and retry
packages/shared/   Zod schemas and response types
```

More detail, including the rules that must always hold: [docs/architecture.md](docs/architecture.md). Business rules: [docs/decisions.md](docs/decisions.md).

## Engineering decisions

| Decision                                                                                           | Instead of                              | Why                                                                                                   | What it costs                                          |
| -------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [Take seats with one conditional update](docs/adr/0001-take-seats-with-a-conditional-update.md)    | Reading the seat count, then writing it | Two requests can't both take the last seats, because PostgreSQL makes the second wait and check again | Bookings for one event queue on its row                |
| [Store an idempotency key on the booking](docs/adr/0002-idempotency-key-on-the-booking.md)         | A separate key table that expires       | A unique index settles repeats, even five at the same moment                                          | Keys are kept as long as bookings                      |
| [Cookie tokens backed by database sessions](docs/adr/0003-cookie-tokens-with-database-sessions.md) | Stateless tokens alone                  | Logout and password changes end a session at once                                                     | One lookup on every signed-in request                  |
| [Send email through a transactional outbox](docs/adr/0004-transactional-outbox-for-email.md)       | Adding a job after saving               | A crash or Redis outage can't lose a booking email                                                    | An extra table and relay, and rarely a duplicate email |
| [Cache events, read seats live](docs/adr/0005-cache-events-read-seats-live.md)                     | Caching whole replies                   | The cache survives a rush of bookings and never shows old seat counts                                 | One small query on every cached read                   |
| [Keep working when Redis is down](docs/adr/0006-keep-working-without-redis.md)                     | Failing requests until Redis returns    | Visitors and bookings are not affected                                                                | Limits then count per process, and emails wait         |

## Getting started

You need:

- Node.js 22.12 or newer (`.nvmrc` says 22)
- pnpm 11.10.0 (`corepack enable` provides it)
- Docker with Compose
- `openssl`, or any other way to make two random secrets

```bash
git clone https://github.com/venkateshg12/event-booking-kata.git && cd event-booking-kata
pnpm install && cp apps/api/.env.example apps/api/.env
```

In `apps/api/.env`, set `JWT_SECRET` and `JWT_REFRESH_SECRET` (make each with `openssl rand -hex 32`), and `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8 characters or more) for your admin account. Then:

```bash
docker compose up -d --wait
pnpm --filter @event-booking/api db:deploy && pnpm --filter @event-booking/api db:seed && pnpm --filter @event-booking/api db:seed:demo
pnpm dev
```

Open <http://localhost:5173>. The API listens on port 4000.

- Log in as the admin with the email and password you set.
- To try a normal user, register on the site. Without Gmail settings the activation email is printed in the terminal, link included.
- `db:seed:demo` adds 16 upcoming sample events and is safe to run again.

### Environment variables

API (`apps/api/.env`):

| Variable                                           | Required      | Example                                                     | What it is for                                             |
| -------------------------------------------------- | ------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`                                     | Yes           | `postgresql://booking:booking@localhost:5440/event_booking` | The database                                               |
| `JWT_SECRET`                                       | Yes           | 64 hex characters                                           | Signs access tokens                                        |
| `JWT_REFRESH_SECRET`                               | Yes           | 64 hex characters                                           | Signs refresh tokens                                       |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`                    | For `db:seed` | `admin@example.com`                                         | The admin account                                          |
| `REDIS_URL`                                        | No            | `redis://localhost:6390`                                    | Rate limits and job queues. Without it they stay in memory |
| `REDIS_CACHE_URL`                                  | No            | `redis://localhost:6392`                                    | Event cache. Without it nothing is cached                  |
| `CLIENT_URL`                                       | No            | `http://localhost:5173`                                     | Where links in emails point                                |
| `PORT`                                             | No            | `4000`                                                      | API port                                                   |
| `TRUST_PROXY`                                      | No            | `0`                                                         | Number of proxies in front of the API                      |
| `START_WORKER_IN_API`                              | No            | `true`                                                      | `false` runs email jobs in their own process               |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`         | No            | from Google Cloud                                           | Google sign-in and Gmail                                   |
| `GMAIL_SENDER_EMAIL`, `GMAIL_SENDER_REFRESH_TOKEN` | No            | from Google Cloud                                           | Sends real email. Without them emails are printed          |
| `NODE_ENV`                                         | No            | `production`                                                | Marks cookies `Secure` and blocks the demo seed            |
| `TEST_DATABASE_URL`, `TEST_REDIS_URL`              | No            | ports 5441 and 6391                                         | Used by the tests only                                     |

Web app (`apps/web/.env`, optional):

| Variable                | Required | Example                 | What it is for             |
| ----------------------- | -------- | ----------------------- | -------------------------- |
| `VITE_GOOGLE_CLIENT_ID` | No       | from Google Cloud       | Shows the Google button    |
| `VITE_API_PROXY_TARGET` | No       | `http://localhost:4000` | Where Vite forwards `/api` |

## API

A user's journey: register, activate from the email, log in (cookies are set), list events, book, then look under bookings or cancel. Every reply has one shape: `{ "status", "data", "meta"?, "errors"? }`.

| Method and path                  | Who       | What it does                                                                                |
| -------------------------------- | --------- | ------------------------------------------------------------------------------------------- |
| `GET /api/events`                | Anyone    | Upcoming events, 12 a page                                                                  |
| `GET /api/events/search`         | Anyone    | Filter by `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`, `sort`, `page` |
| `GET /api/events/:id`            | Anyone    | One event                                                                                   |
| `POST /api/events/:id/book`      | Signed in | Book `{ "tickets": 1 to 7 }`                                                                |
| `GET /api/bookings/me`           | Signed in | Own bookings, 10 a page, `?tab=`                                                            |
| `POST /api/bookings/:id/cancel`  | Owner     | Cancel a booking                                                                            |
| `POST /api/events`               | Admin     | Create an event                                                                             |
| `PUT /api/events/:id`            | Admin     | Edit an event (not its seats)                                                               |
| `DELETE /api/events/:id`         | Admin     | Soft delete, cancelling its bookings                                                        |
| `POST /api/events/:id/add-seats` | Admin     | Add seats                                                                                   |

<details>
<summary>Sign-in, admin and health endpoints</summary>

| Method and path                                 | Who            | What it does                                   |
| ----------------------------------------------- | -------------- | ---------------------------------------------- |
| `POST /api/auth/register`                       | Anyone         | Create an account and send the activation link |
| `POST /api/auth/verify/:token`                  | Anyone         | Activate and sign in                           |
| `POST /api/auth/verify/resend`                  | Anyone         | Send a new activation link                     |
| `POST /api/auth/login`                          | Anyone         | Sign in                                        |
| `POST /api/auth/google`                         | Anyone         | Sign in or sign up with Google                 |
| `POST /api/auth/password/forgot`                | Anyone         | Send a reset link                              |
| `POST /api/auth/password/reset/:token`          | Anyone         | Set a new password                             |
| `POST /api/auth/refresh`                        | Refresh cookie | New tokens                                     |
| `POST /api/auth/logout`                         | Anyone         | End the session                                |
| `GET /api/auth/session`                         | Anyone         | The signed-in user, or `null`                  |
| `GET /api/auth/me`, `PATCH /api/auth/me`        | Signed in      | Read the profile, change the name              |
| `POST /api/auth/password/change`                | Signed in      | Change the password                            |
| `GET /api/admin/events`, `GET /api/admin/stats` | Admin          | Events with sales, `?when=past`                |
| `GET /api/admin/queues`                         | Admin          | Job dashboard                                  |
| `GET /api/health`, `GET /api/health/ready`      | Anyone         | The process, and each dependency               |

</details>

### Example: book two tickets

```bash
curl -X POST http://localhost:4000/api/events/EVENT_ID/book \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 6f1c1d2e-booking-1' \
  -b cookies.txt \
  -d '{"tickets": 2}'
```

```json
{
  "status": "success",
  "data": {
    "id": "ba482b3b-1df8-49a1-ab2f-57f2d4be591a",
    "tickets": 2,
    "totalPrice": 100000,
    "status": "CONFIRMED",
    "bookedAt": "2026-12-13T13:33:09.066Z",
    "cancelledAt": null,
    "event": {
      "id": "a4ee76ab-1983-44bf-b4e6-3117867f005f",
      "code": "DEMO-ROCK-NIGHT",
      "name": "Rock Night",
      "venue": "Palace Grounds",
      "startsAt": "2026-12-16T13:00:00.000Z"
    }
  }
}
```

`cookies.txt` comes from logging in with `curl -c cookies.txt`. Sending the same request again returns the same booking with status 200 and takes no more seats.

## Testing

| Suite                                   | Tests |
| --------------------------------------- | ----- |
| Shared schemas                          | 121   |
| API, against a real PostgreSQL          | 804   |
| Web app, with a fake API                | 621   |
| Production bundle                       | 4     |
| Browser journeys (Playwright, Chromium) | 94    |

All passed on 2026-12-13. Line coverage from `pnpm coverage` is 96.2% for the API, 95.9% for the web app and 98.1% for the shared package. What is not covered is listed in the [test report](docs/test-report.md).

```bash
docker compose up -d --wait db-test redis-test
DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm --filter @event-booking/api db:deploy
pnpm test
pnpm coverage
pnpm --filter @event-booking/web exec playwright install chromium
pnpm --filter @event-booking/web e2e
```

Most features went in as a commit of failing tests followed by the commit that makes them pass, and the history shows the pairs.

## How it was built

Rules were written down first in [docs/decisions.md](docs/decisions.md), then each group of features was built test-first. Commits use short prefixes (`test:`, `feat:`, `fix:`, `docs:`, `chore:`), and CI runs lint, format check, type check, tests, build, browser tests and a dependency audit on every push.

### My AI Usage

- **Why I built it:** an Incubyte TDD kata for an internship assessment.
- **AI used:** Claude Code, to write code, tests and docs, and a second Claude Code session to plan, write prompts, review replies and tidy the docs. I made the commits until the last features, where I let Claude commit.
- **What I decided or checked myself:** I approved the business rules before they were built. I put the theme button in the top bar so that guests can use it too. I had the docs renamed to one style, and I left the planned notification bell out to finish the rest properly.
- **Where the AI was wrong, or I disagreed:**
  - A test Claude wrote expected an empty clipboard, but the test library keeps one for the whole file, so it failed whatever the app did. It was fixed in its own commit, which says so.
  - Claude suggested making the menus non-modal to pass an accessibility check. The second session advised against it, and I kept them modal, skipping only that one rule while a menu is open.
  - Code Claude wrote returned a 500 for a NUL character in a search and in other inputs. It was fixed test-first.
- **What I learned:** A failing test can be the test's fault, not the code's. An accessibility checker can report something no user can reach, so it is worth checking before changing the app. Anything that changes with every booking, like seats or "Selling fast", has to be read live, not cached.

The second session drafted these points from the chat history, and I reviewed them. The history is in [prompts/](prompts/), with only passwords and keys, email addresses, phone numbers and local file paths hidden. Test numbers are in the [test report](docs/test-report.md).

## Security and performance

- Passwords are hashed with bcrypt. A wrong email and a wrong password give the same message and take the same time.
- Tokens are httpOnly, `SameSite=Lax` cookies. Refresh tokens work once, and reusing an old one ends the session.
- Activation and reset links last 10 minutes, and only their hashes are stored.
- Request bodies and queries are validated with Zod. Text typed by people is escaped in emails and can't add an email header.
- Sign-in, sign-up, email, booking and admin routes are rate limited, and the API sends strict security headers.
- Event pages are cached in Redis, lists are paged, and the busiest lookups are indexed.
- Admin and profile pages load only when opened. A test keeps a guest's first load under 230 kB gzipped.

> [!NOTE]
> The web app's own security headers are meant to be set by its host, and nothing sets them yet.

## Known limitations and next steps

- No payment, no choosing of particular seats and no holding seats while deciding.
- Not deployed. The plan is Vercel for the web app, Render for the API and Neon for the database.
- Google sign-in and real email need your own Google credentials, and the tests replace both with fakes.
- While Redis is down, rate limits count per process.
- A crash between Gmail accepting an email and the app recording it can send that email twice.
- A cached list can show an event for up to a minute after it starts. Booking it is still refused.
- Prices are in rupees and emails show India time.
- Events have no end time, so calendar entries last 2 hours.
- Browser tests run in Chromium only, and there are no load tests.

## Author

Venkatesh Gurugubelli: [GitHub](https://github.com/venkateshg12) · [LinkedIn](https://www.linkedin.com/in/venkateshgurugubelli)
