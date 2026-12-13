# Background jobs

Sends every email outside the request, retries the ones that fail, and **never loses one**, even if Redis or the server goes down at the wrong moment.

See the [overview](00-overview.md) for how this fits with rate limiting and caching. Built last, after [caching](02-caching.md).

_Last updated: 2026-12-13_

---

## 1. Jobs

| Job                             | Trigger                                                    | What it does                                                                              |
| ------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `booking.confirmed`             | A booking is made                                          | Emails the booker: event, date, venue, tickets, total                                     |
| `booking.cancelled`             | A user cancels                                             | Emails the booker: what was cancelled, seats returned                                     |
| `event.cancelled`               | An admin deletes an event (E8)                             | Emails **every user whose booking it cancelled**                                          |
| `auth.activation`, `auth.reset` | Register, login before activating, resend, forgot password | Makes the link and emails it, retried like any email                                      |
| `maintenance.cleanup`           | Every night at 03:00 UTC, and at startup                   | Deletes expired sessions and links, and outbox rows and sent-email keys older than 7 days |

## 2. The problem with "just add a job"

The obvious code is: save the booking, then add a job to the queue.

```
1. booking saved in PostgreSQL   ✔
2. server crashes, or Redis is down
3. job never added               ✘  the user never gets an email, and nobody knows
```

Doing it the other way round is worse: the job can run for a booking that was rolled back. A database and Redis cannot share one transaction.

## 3. The design: transactional outbox

```
 request transaction (PostgreSQL)                relay (woken, or polling)             worker
┌──────────────────────────────────┐     ┌──────────────────────────────┐     ┌───────────────────────┐
│ UPDATE events SET seats = …       │     │ claim up to 50 PENDING rows   │     │ load fresh data by id  │
│ INSERT INTO bookings …            │ ──► │ (FOR UPDATE SKIP LOCKED)      │ ──► │ render the email       │
│ INSERT INTO outbox (type, payload)│     │ add each to BullMQ,           │     │ send through the Mailer│
└──────────────────────────────────┘     │   jobId = outbox row id       │     │ retry on failure       │
        one commit: all or nothing        │ mark them DISPATCHED          │     └───────────────────────┘
                                          └──────────────────────────────┘
```

- **The outbox row is written in the same transaction as the change.** If the booking commits, the email request exists. If it rolls back, so does the request.
- **The relay moves rows to Redis.** If Redis is down, rows wait in PostgreSQL and go out when it returns.
- **`FOR UPDATE SKIP LOCKED`** lets several relays run at once without taking the same row. The claim is one statement that also **leases** the rows (moves `availableAt` 60 s ahead), then the rows go to Redis outside any transaction: holding the lock while calling Redis (or Gmail, without Redis) would run into Prisma's 5 s transaction limit. A relay that crashes gets its rows back when the lease ends.
- **When it runs:** a write in the same process wakes it after the commit (`outbox/signal.ts`). After a full batch of 50 it runs again at once; while rows come, every second; otherwise it sleeps until the next row is due, **at most 10 minutes**. A free Neon database scales to zero after 5 minutes without a query, so polling every second (or every 30 s) would keep it awake all day. A separate `pnpm worker` process isn't woken by the API's writes: its emails can wait up to 10 minutes.
- **The BullMQ job id is the outbox row id.** If the relay adds a job and crashes before marking the row, the next run adds it again with the same id, and BullMQ ignores the duplicate.

### Outbox table

```prisma
model OutboxMessage {
  id           String       @id @default(uuid())
  type         String       // 'booking.confirmed', 'event.cancelled', …
  payload      Json         // ids only, never personal data or rendered emails
  status       OutboxStatus @default(PENDING)
  attempts     Int          @default(0)
  availableAt  DateTime     @default(now()) @db.Timestamptz // the relay waits until then
  lastError    String?
  createdAt    DateTime     @default(now()) @db.Timestamptz
  dispatchedAt DateTime?    @db.Timestamptz

  @@index([status, availableAt])
}

enum OutboxStatus { PENDING DISPATCHED FAILED }
```

- **Booking writes its row before taking the seats**, so a refused booking rolls the row back with it. Deleting an event writes `event.cancelled` only when it cancelled bookings.
- **Payloads hold ids only** (`{ bookingId }`, `{ eventId }`). The worker reads fresh data, so an email never shows data that changed after the job was queued, and no email address sits in Redis.
- If adding to the queue fails, the relay raises `attempts` and pushes `availableAt` back (1 s, 2 s, 4 s … up to 5 min). After 20 attempts the row becomes `FAILED` and is logged.

### Activation and reset emails don't use the outbox

They go straight to the queue (`jobQueue.add`), from register, login before activating, resend and forgot password. If that fails, the failure is logged, the reply doesn't change, and the user presses "resend", which is already built. The outbox is for emails nobody can ask for again.

**Without Redis** the job runs in the API process, in the background: the reply never waits for Gmail. Waiting would make it slow, and a slower forgot-password reply would tell that the account exists. With Redis the reply waits only for one Redis write.

**The worker makes the link** (decided 2026-12-13). Links are stored only as a hash, so a job made after the link was saved would have to carry the raw token into Redis (kept 24 hours) and onto the admin dashboard, where an admin could use a live reset link. Instead the job holds only `{ userId }` (its name says which email), and the worker creates the link (replacing the old one, as "resend" does) and sends it. No token ever reaches Redis, and the 10 minutes start when the email is sent. A rare duplicate send leaves the first email's link dead. An activation job for an account that is active by then, or a job for a deleted user, sends nothing.

## 4. Queues

Two queues with different jobs: one decides **who** to email, the other **delivers** one email.

| Queue           | Jobs                                                        | Concurrency                     | Attempts | Backoff           | Why separate                                                                        |
| --------------- | ----------------------------------------------------------- | ------------------------------- | -------- | ----------------- | ----------------------------------------------------------------------------------- |
| `notifications` | `booking.confirmed`, `booking.cancelled`, `event.cancelled` | 5                               | 5        | exponential, 5 s  | Reads the database and adds one `email` job per person. Cheap, can run in parallel. |
| `email`         | `email.send`, `auth.activation`, `auth.reset`               | 2, rate limited to 2 per second | 6        | exponential, 30 s | Talks to Gmail, which has quotas. One slow email doesn't hold up the others.        |
| `maintenance`   | `maintenance.cleanup`                                       | 1                               | 3        | fixed, 1 min      | A scheduled job, never in the way of email.                                         |

**Fan-out example:** deleting an event with 300 bookings adds one `event.cancelled` job. Its processor reads the cancelled bookings in pages of 100 and adds 300 `email.send` jobs, each with id `event-cancelled_{eventId}_{userId}` (BullMQ refuses `:` in a custom id; ids are UUIDs, which already hold `-`). A user with three bookings gets **one** email listing all three.

**Finished jobs are kept for 24 hours, failed ones for 7 days**, so they can be inspected and retried from the dashboard. 24 hours is longer than any relay retry, so duplicate ids are still recognised.

## 5. Failures

| Failure                | Example                                               | Handling                                                                       |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------ |
| Temporary              | Gmail 429 or 5xx, network error                       | Throw: BullMQ retries with backoff                                             |
| Permanent              | Gmail 400 (bad address), the booking no longer exists | Throw `UnrecoverableError`: moved to failed at once, no retries                |
| Worker crashes mid-job | The process is killed                                 | BullMQ notices the job stalled and runs it again                               |
| Redis down             |                                                       | Outbox rows wait; the relay keeps retrying                                     |
| Every attempt used     | Gmail down for an hour                                | Job stays in the failed set for 7 days; an admin retries it from the dashboard |

`gmailMailer` is changed to throw an error that carries the HTTP status, so the processor can tell the two kinds apart.

### Delivered once, mostly

Email is **at-least-once**: if the worker sends an email and crashes before BullMQ records success, it is sent again. To make that rare:

- A `SentEmail` table with a unique `key` (the job id). The processor checks it before sending and inserts it after. The only gap left is a crash between Gmail accepting the email and that insert.
- Gmail has no idempotency key, so exactly-once is not possible. This is stated, not hidden.

## 6. Processes

| Setting                                     | What runs where                                                                           | When to use                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `START_WORKER_IN_API=true` (default)        | The API process also runs the relay and the workers                                       | Local development, and a single free hosting instance                                    |
| `START_WORKER_IN_API=false` + `pnpm worker` | Workers, relay and cleanup in `src/worker.ts`, a separate process; the API only adds jobs | When the host allows a background worker. A crash in email code can't take the API down. |

- **Without `REDIS_URL`**, `config/deps.ts` builds an `InlineJobQueue`: `add` runs the processor in the same process right away. Local development and API tests work with only Postgres, like the console mailer today.
- **Worker connections** use `maxRetriesPerRequest: null`, as BullMQ requires, so workers wait for Redis instead of failing.
- **Graceful shutdown** (`utils/process/shutdown.ts`, in `server.ts` and `worker.ts`): stop taking requests, stop the relay, `await worker.close()` (finishes running jobs), close the queues and the Redis connections, then disconnect Prisma. Each step runs after the one before, the rest still run when one fails, and the 10-second hard exit stays. While Redis is down the workers close without waiting: a running job can't be marked finished then, and BullMQ would wait for Redis to come back. Such a job is found stalled later and runs again.

## 7. Dashboard and readiness

Bull Board at `/api/admin/queues`, behind `authenticate` and `requireAdmin`, in every environment. It shows waiting, running, finished and failed jobs, with their errors, and can retry failed ones. Guests get 401 and users 403. Without Redis there are no queues to show: admins get 503 "The job dashboard needs Redis".

- **Its own CSP** (decided 2026-12-13). Every API reply says `default-src 'none'`, which gives the dashboard a blank page. Its replies only get `script-src`, `connect-src`, `img-src` (and `data:`), `font-src` from `'self'`, `style-src 'self' 'unsafe-inline'` (the page uses inline styles), `base-uri` and `form-action 'self'`, and `frame-ancestors 'none'`. The page's Google Fonts link is blocked, so it uses a system font and an admin's IP never goes to Google. Its only inline script is JSON data, which a CSP doesn't block.
- **Retry only** (decided 2026-12-13). Bull Board is read-only (no retry) or writable, and writable also means add, edit, clean, empty, pause and obliterate: one click could wipe emails not sent yet. A guard lets through reads and the two retry routes (all failed jobs of a queue, or one job) only; everything else gets 403. It is an allow-list, so an action a newer Bull Board adds is refused too.
- The access token lasts 15 minutes; after that the dashboard's requests get 401 until the admin reloads the web app, which refreshes it.

**Readiness:** `GET /api/health/ready` reports `{ status, checks: { database, redis, cache, queue } }`, each `up`, `down` or `off` (not configured), each check within 1 s. Only the database being down gives 503 (`status: "down"`); the others have a fallback, so one of them down is `degraded` with 200. A host that restarts on a failed check would otherwise restart a working API whenever Redis blinks. It is never cached and, like `/api/health`, not rate limited. `GET /api/health` stays the liveness check.

## 8. Code shape

```ts
// jobs/jobQueue.ts
type JobName =
  | 'booking.confirmed'
  | 'booking.cancelled'
  | 'event.cancelled'
  | 'email.send'
  | 'auth.activation'
  | 'auth.reset'
  | 'maintenance.cleanup';

interface JobQueue {
  add<N extends JobName>(name: N, payload: JobPayloads[N], opts: { jobId: string }): Promise<void>;
}
```

- **Processors are plain functions** with their dependencies passed in: `processBookingConfirmed({ bookings, jobQueue })(payload)`. Tests call them directly with fakes. No BullMQ in their tests.
- **Repositories write outbox rows inside their transactions:** `bookings.create(...)` gains one `tx.outboxMessage.create(...)`. The service doesn't know the outbox exists; the rule "booking and email request together" lives where the transaction is.
- **Payloads are checked with Zod** when a job starts. A malformed payload is a permanent failure, not five retries.
- **Templates** grow from `utils/email/templates.ts`. Any text a user typed (event names, venues) is HTML-escaped, which today's templates don't need because they hold only links.

## 9. Frontend

Small text changes, no new screens:

- The "Booking confirmed" popup adds "We've emailed you the details."
- The admin's delete warning adds "Everyone with a booking will be emailed."
- The cancel toast adds "We've emailed you a confirmation."

## 10. Testing

| Level       | What                                                                                                                      | How                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| API         | Booking, cancel and delete write their outbox rows in the same transaction; a refused booking writes none                 | Supertest + test database                        |
| API         | A transaction that fails after the outbox insert leaves no row                                                            | Repository test that forces an error             |
| Integration | Two relays at once dispatch each row exactly once                                                                         | Two relay instances, test database, `redis-test` |
| Unit        | Relay backoff, `FAILED` after 20 attempts, re-adding a dispatched id is harmless                                          | Fake queue, fake clock                           |
| Unit        | Each processor: right emails to the right people; one email per user on fan-out; skipped when already in `SentEmail`      | Fakes                                            |
| Unit        | Error kinds: 429/5xx retried, 400 and missing data unrecoverable, bad payload unrecoverable                               | Fake mailer                                      |
| Integration | A job added to the real queue is processed and the fake mailer receives it; retry then success; unrecoverable not retried | `redis-test`, real worker                        |
| API         | Dashboard: guest 401, user 403, admin 200                                                                                 | Supertest                                        |
| Unit        | Templates escape `<script>` in an event name                                                                              | Plain function test                              |
| Playwright  | Book → the activation-style mail file shows the confirmation email                                                        | Existing file mailer from P1                     |

## 11. Phases

### J0: Queue setup (setup only)

- `bullmq` in `apps/api`; queue connection options in `config/redis.ts`; `src/worker.ts`; `pnpm worker` script; `START_WORKER_IN_API` in `env.ts`.

### J1: Outbox table

- **Red:** API tests that booking, cancel and delete write rows, atomically.
- **Green:** Prisma model and migration, `outbox.repository.ts`, inserts inside the three existing transactions.

### J2: Relay

- **Red:** claim and dispatch, two relays, backoff, `FAILED`, duplicate ids.
- **Green:** `jobs/outbox/relay.ts` with `SKIP LOCKED` raw SQL; `JobQueue` with `BullJobQueue` and `InlineJobQueue`.

### J3: Email delivery

- **Red:** `email.send` processor, `SentEmail` check, error kinds, Gmail status on errors, template escaping.
- **Green:** the processor, `SentEmail` model, mailer error type, new templates.

### J4: Notifications

- **Red:** `booking.confirmed`, `booking.cancelled` and `event.cancelled` processors, including fan-out in pages and one email per user.
- **Green:** the three processors and the workers that run them.

**Done (2026-12-13):** J0 to J4. The browser tests run the relay and workers in the e2e API (`e2e/emails.spec.ts`), with Redis and without.

### J5: Auth emails through the queue

- **Red:** register, login before activating, resend and forgot-password add a job instead of calling the mailer; replies unchanged.
- **Green:** `auth.service.ts` uses `jobQueue`; the mailer moves to the email processor.

### J6: Nightly cleanup

- **Red:** expired sessions and links, and sent or failed outbox rows and sent-email keys older than 7 days, are deleted; nothing else is, never a pending row. (A used link is already gone: using it deletes it.)
- **Green:** the `maintenance.cleanup` processor and its schedule (BullMQ job scheduler, so it is set up once however many processes start). It also runs once when the jobs start: a free host can be asleep at 03:00.

### J7: Dashboard, shutdown, readiness

- **Red:** dashboard access tests; `/api/health/ready` answers per dependency.
- **Green:** Bull Board behind the admin guard; graceful shutdown in `server.ts` and `worker.ts`; the readiness route.

### J8: Frontend text and docs

- **Red:** web tests for the three new sentences.
- **Green:** the text, each a separate line. DECISIONS.md: the outbox and at-least-once delivery. ARCHITECTURE.md: `jobs/`. The README (audit group 5) will cover `pnpm worker` and the dashboard.

**Done (2026-12-13):** J5 to J8. Checked by hand: with Redis stopped, a booking succeeded and its email arrived 16 s after Redis started again; a SIGTERM shut the API down in under 30 ms, with Redis up and with it stopped.

**Done when:** with Redis stopped, a booking still succeeds and its email arrives after Redis starts again; and killing the worker mid-send never loses an email.

## 12. Trade-offs and limits

- **Emails are at-least-once.** A crash in one narrow gap can send one twice. Never zero times.
- **A write in the same process wakes the relay at once**; a separate `pnpm worker` isn't woken, so its emails can wait up to 10 minutes. PostgreSQL `LISTEN/NOTIFY` could wake it too, but it holds a connection open, which keeps a free Neon database awake.
- **The outbox table grows.** The nightly cleanup keeps 7 days of sent and failed rows; a pending row is kept however old.
- **Running the worker inside the API** shares its memory and CPU. Fine at this size; the switch to a separate process is one setting.
