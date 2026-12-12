# Platform: rate limiting, caching and background jobs

Three pieces that sit around the API, built in this order:

1. [Rate limiting](01-rate-limiting.md): stops brute force on login, inbox flooding through "forgot password", and one client hogging the API.
2. [Caching](02-caching.md): serves the public event list, search and event page from Redis, without ever showing a stale seat count.
3. [Background jobs](03-background-jobs.md): sends email outside the request (booking confirmed, booking cancelled, event cancelled, activation, reset), with retries, and never loses one.

Each one is built test-first in small red/green groups, like the rest of the project. The phases are listed at the end of each file.

_Last updated: 2026-12-12_

---

## One rule for all three

**Redis makes the app faster and safer, but the app must keep working without it.**

| Redis is down or slow | Rate limiter                                         | Cache                                      | Background jobs                                        |
| --------------------- | ---------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------ |
| What happens          | Switches to an in-memory limiter in each API process | Every read is a miss: the database answers | Email requests wait as rows in PostgreSQL (the outbox) |
| What the user sees    | Nothing. Limits still apply.                         | Nothing. Pages are a little slower.        | Nothing. Emails arrive late, not never.                |
| What we give up       | Limits count per process, not across processes       | Speed                                      | Delay                                                  |
| When Redis returns    | The breaker tries Redis again after 30 s             | The next read fills the cache              | The relay sends everything that waited                 |

A **circuit breaker** (written once, used by the limiter and the cache) stops a dead or hanging Redis from adding its timeout to every request.

## How the pieces fit

```
                     ┌──────────────── API process ─────────────────┐
 browser ─► Vercel ─►│ rateLimit ─► route ─► controller ─► service   │
   (/api/* rewrite)  │    │                                │   │     │
                     │    │                       cache ◄──┘   └─► repository ─► PostgreSQL
                     │    ▼                         │                     │  (outbox rows written in
                     │ Redis (limits, queues) ◄─────┼── relay ◄───────────┘   the same transaction)
                     │    │                         ▼
                     │    │                 Redis (cache only)
                     └────┼──────────────────────────────────────────────┘
                          ▼
                 worker (same process, or `pnpm worker`) ─► Gmail API
```

## Two Redis instances, on purpose

| Instance      | Holds                           | Memory policy                   | Persistence | Why                                                        |
| ------------- | ------------------------------- | ------------------------------- | ----------- | ---------------------------------------------------------- |
| `redis`       | Rate limit counters, job queues | `noeviction`                    | AOF on      | Redis must **never** throw away a queued job to make room. |
| `redis-cache` | Cached responses only           | `allkeys-lru`, `maxmemory 64mb` | Off         | A cache **should** throw away old entries when full.       |

One instance cannot do both: `noeviction` makes a full cache refuse writes, and `allkeys-lru` lets a full queue lose jobs. If the host gives only one Redis, run the cache with `REDIS_CACHE_URL` unset (cache off) rather than share it.

## Local and CI setup

Added to `docker-compose.yml`, on non-default ports bound to localhost, like the databases:

| Service       | Port                      | Used by                                                            |
| ------------- | ------------------------- | ------------------------------------------------------------------ |
| `redis`       | `6390`                    | Dev: limiter and queues                                            |
| `redis-cache` | `6392`                    | Dev: cache                                                         |
| `redis-test`  | `6391`, in memory (tmpfs) | Tests and Playwright: everything, one logical database per concern |

CI adds `redis-test` as a service container next to Postgres, in both the `ci` and `e2e` jobs.

## Environment variables

All optional, so a fresh clone still runs with only Postgres.

| Variable              | Default | Without it                                                                                             |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| `REDIS_URL`           | unset   | Limiter uses memory only; jobs run in-process right away (see 03)                                      |
| `REDIS_CACHE_URL`     | unset   | Cache is off: every read goes to the database                                                          |
| `TRUST_PROXY`         | `0`     | `req.ip` is the direct peer. In production, set to the number of proxies in front of the API (see 01). |
| `START_WORKER_IN_API` | `true`  | Set `false` when the worker runs as its own process (`pnpm worker`)                                    |

`constants/env.ts` reads them like every other variable.

## Where the code goes

Following [ARCHITECTURE.md](../ARCHITECTURE.md): interfaces are passed in through `config/deps.ts`, so every test can use a fake.

```
apps/api/src/
├── config/
│   ├── deps.ts                 builds the real limiter store, cache and job queue
│   └── redis.ts                creates Redis clients with the right options for each use
├── utils/
│   ├── resilience/             circuitBreaker.ts, shared by the limiter and the cache
│   ├── rateLimiter/            policies, memory store, Redis store (Lua), resilient store
│   └── cache/                  Cache interface, Redis cache, keys
├── middleware/
│   └── rateLimit.ts            rateLimit(policy) middleware
├── jobs/
│   ├── queues.ts               queue names and default job options
│   ├── jobQueue.ts             JobQueue interface, BullMQ and inline implementations
│   ├── outbox/                 relay: outbox rows → queue
│   ├── processors/             what each job does (pure functions of their deps)
│   ├── workers.ts              starts the BullMQ workers
│   └── dashboard.ts            queue dashboard, admins only
├── repositories/
│   └── outbox.repository.ts    the only code that touches the outbox table
└── worker.ts                   entry point for a separate worker process
```

## Health checks

- `GET /api/health` stays as it is: `{ "status": "ok" }` means the process is up.
- `GET /api/health/ready` (new, phase J7) answers 200 or 503 with one line per dependency: `database`, `redis`, `cache`, `queue` (each `up`, `down` or `off`). Only the database being down makes it 503, because the app works without Redis.

## Order of work

| Step | Doc                                            | Why this order                                                                           |
| ---- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1    | [01-rate-limiting.md](01-rate-limiting.md)     | Builds the Redis setup and the circuit breaker that the other two reuse. Security first. |
| 2    | [02-caching.md](02-caching.md)                 | Reuses the breaker. Independent of jobs.                                                 |
| 3    | [03-background-jobs.md](03-background-jobs.md) | Needs Redis and adds a database table. Changes the most code, so it comes last.          |

Each doc ends with its own phases and a "done when" list. After all three: update [ARCHITECTURE.md](../ARCHITECTURE.md), [DECISIONS.md](../DECISIONS.md), [TRACKER.md](../TRACKER.md) and the README.
