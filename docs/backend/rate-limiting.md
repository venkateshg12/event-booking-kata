# Rate limiting

Limits how often a client can call the API, with stricter limits where an attacker gains something: logging in, sending emails and booking.

See the [overview](overview.md) for how this fits with caching and background jobs.

_Last updated: 2026-12-12_

---

## 1. What it protects against

| Threat                              | Example                                         | Policy that stops it                |
| ----------------------------------- | ----------------------------------------------- | ----------------------------------- |
| Password guessing on one account    | 1,000 passwords tried for `asha@example.com`    | `login` (per IP + email)            |
| Password spraying                   | One password tried on 1,000 accounts            | `login-ip` (per IP)                 |
| Inbox flooding and email quota burn | "Forgot password" sent 500 times to one address | `email-send` (per email and per IP) |
| Fake sign-ups                       | A script registering accounts                   | `register` (per IP)                 |
| Token guessing                      | Trying reset or activation tokens               | `token` (per IP)                    |
| Booking bots                        | A script grabbing every seat                    | `booking` (per user)                |
| One client hogging the API          | A loop calling `/api/events/search`             | `api` (per IP, all routes)          |

It does **not** stop a large distributed attack. That is the job of the host's edge (Vercel, Render). This layer protects the application's own logic.

## 2. Policies

One table, in `utils/rateLimiter/policies.ts`. Every limit lives here and nowhere else.

| Policy            | Applied to                                                         | Key        | Limit | Window |
| ----------------- | ------------------------------------------------------------------ | ---------- | ----- | ------ |
| `api`             | every `/api/*` route except `/api/health*`                         | IP         | 300   | 1 min  |
| `login`           | `POST /auth/login`                                                 | IP + email | 5     | 15 min |
| `login-ip`        | `POST /auth/login`                                                 | IP         | 30    | 15 min |
| `register`        | `POST /auth/register`                                              | IP         | 5     | 1 hour |
| `email-send`      | `POST /auth/password/forgot`, `POST /auth/verify/resend`           | email      | 3     | 1 hour |
| `email-send-ip`   | same two routes                                                    | IP         | 10    | 1 hour |
| `token`           | `POST /auth/verify/:token`, `POST /auth/password/reset/:token`     | IP         | 10    | 15 min |
| `google`          | `POST /auth/google`                                                | IP         | 20    | 15 min |
| `refresh`         | `POST /auth/refresh`                                               | IP         | 60    | 1 min  |
| `booking`         | `POST /events/:id/book`, `POST /bookings/:id/cancel`               | user id    | 20    | 1 min  |
| `admin-write`     | `POST`, `PUT`, `DELETE` under `/events`, except `/events/:id/book` | user id    | 60    | 1 min  |
| `password-change` | `POST /auth/password/change`                                       | user id    | 5     | 15 min |

Rules:

- **A successful login clears the `login` key** for that IP and email, so a user who mistyped twice starts fresh. `login-ip` is not cleared: it counts attempts across accounts.
- **Email keys are normalised and hashed:** trimmed, lowercased, then SHA-256. Redis never holds an email address.
- **Limits run before validation**, so invalid requests count too. Otherwise an attacker sends bad input for free.
- **`email-send` replies the same way when limited**: the route already gives one reply whether or not the account exists, and a 429 must not reveal it either. The limit is checked per email whether or not the account exists.
- **A successful password change clears the `password-change` key**, like login: it counts wrong guesses of the current password.
- `booking`, `admin-write` and `password-change` run after `authenticate`, so the key is the user id, not the IP. Many people behind one office network are not punished for each other.
- **A repeat with the same `Idempotency-Key` counts too** (DECISIONS B11). It books nothing, but it still costs the server a request; a client retrying in a loop is exactly what the limit is for.

## 3. Algorithm: sliding window counter

Each key keeps two counters: the current fixed window and the previous one. The count used is:

```
count = current + previous × (time left in the current window ÷ window length)
```

Example: limit 5 per 15 min, 9 minutes into the window, 3 attempts in the last window and 2 so far in this one. `count = 2 + 3 × 6/15 = 3.2`, so the next attempt (4.2) is allowed.

| Algorithm                  | Memory per key        | Accuracy                                 | Why not chosen                                             |
| -------------------------- | --------------------- | ---------------------------------------- | ---------------------------------------------------------- |
| Fixed window               | 1 number              | Allows 2× the limit across a window edge | Too loose for login                                        |
| Sliding window log         | One entry per request | Exact                                    | Memory grows with the limit (300 entries per IP for `api`) |
| Token bucket               | 2 numbers             | Exact, allows bursts                     | Harder to explain "5 per 15 minutes" to a user             |
| **Sliding window counter** | **2 numbers**         | **Close; never allows 2×**               | **Chosen:** small, fast, no edge burst, easy to explain    |

**Rejected requests are not added**, so a client that keeps retrying while blocked is unblocked on time instead of being locked out forever.

## 4. Design

```
request ─► rateLimit(policy) ─► ResilientStore ─┬─► RedisStore  (Lua script, one round trip, atomic)
                                                │        ▲
                                                │   CircuitBreaker (closed / open / half-open)
                                                │
                                                └─► MemoryStore (same algorithm, per process)
```

### Interfaces

```ts
// utils/rateLimiter/types.ts
type Policy = { name: string; limit: number; windowMs: number };

type LimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number; // never below 0
  resetAt: Date; // when the next request is sure to be allowed
};

interface RateLimitStore {
  hit(key: string, policy: Policy): Promise<LimitResult>;
  reset(key: string, policy: Policy): Promise<void>;
}
```

`MemoryStore`, `RedisStore` and `ResilientStore` all implement `RateLimitStore`. The middleware only knows the interface.

### Redis store

- **One Lua script** reads both counters, decides, and increments only when allowed. A script runs atomically in Redis, so two requests at the same moment cannot both take the last slot. It is registered once with ioredis `defineCommand`, which sends it by hash (`EVALSHA`) after the first call.
- **The script uses Redis's clock** (`TIME`), not the API server's, so several API processes agree on the window.
- **Keys:** `rl:{policy}:{window number}:{key}`, with an expiry of two windows. No cleanup job is needed.
- **Client options** (in `config/redis.ts`, `createLimiterRedis`): `maxRetriesPerRequest: 1` and a 100 ms command timeout. The offline queue is on only until the first connect or the first error, then off for good: the first request after start-up waits for the connection instead of failing, and after that a command fails at once while Redis is down instead of waiting. A dropped connection is logged once per outage.

### Memory store

- The same algorithm in a `Map`, with a clock passed in so tests control time.
- Holds at most 10,000 keys. When full, it drops the oldest entries first, so an attacker sending random keys cannot use up the server's memory.
- An expired-entry sweep runs every minute on a timer that does not keep the process alive.

### Circuit breaker (`utils/resilience/circuitBreaker.ts`)

Written once here and reused by the cache.

| State     | Behaviour                                         | Moves to                        |
| --------- | ------------------------------------------------- | ------------------------------- |
| Closed    | Every call goes to Redis                          | Open after 5 failures in a row  |
| Open      | No call goes to Redis; the fallback answers       | Half-open after 30 s            |
| Half-open | **One** call tries Redis; others use the fallback | Closed if it works, open if not |

State changes are logged once each (`rate limiter: Redis circuit open`), not once per request.

### Middleware (`middleware/rateLimit.ts`)

```ts
const limit = createRateLimit(store);
limit(policy, keyFrom?: (req) => string | undefined, { whenLimited?, clearable? })
```

- If `keyFrom` returns `undefined` (for example, no email in the body), it falls back to the IP.
- Sets headers on **every** response: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` (seconds), from the IETF RateLimit header draft. A route with two limits shows the one closest to running out.
- `whenLimited` replaces the 429 with the route's usual reply (`email-send`). `clearable` lets the controller call `clearOnSuccess(res)` after a good login.
- `middleware/routeLimits.ts` turns the policy table into one middleware per kind of route; `app.ts` passes it to the routers.
- When blocked: **429**, `Retry-After` in seconds, and the usual envelope: `fail({ message: 'Too many attempts. Try again in 12 minutes.', code: 'RATE_LIMITED' })`.
- Never throws because of the store: `ResilientStore` always answers.

### Finding the client's IP

The most common bug in rate limiting is limiting the proxy instead of the user. In production, requests pass through Vercel's rewrite and then Render's proxy, so the direct peer is never the user.

- `app.set('trust proxy', TRUST_PROXY)` with the **number of proxies** in front of the API, never `true`. With `true`, a client can send its own `X-Forwarded-For` and choose its IP.
- IPv6 addresses are cut to their `/64` prefix, because one home or phone gets a whole `/64`.
- The deploy phase checks this by logging `req.ip` for one request and comparing it with the real address.

## 5. Frontend

- `lib/apiError.ts` knows `RATE_LIMITED` and shows the server's message ("Try again in 12 minutes").
- `lib/http.ts` must **not** refresh and retry on 429; only 401 does that.
- The login, register and forgot-password forms show the message under the form, like other errors.

## 6. Testing

| Level        | What                                                                                                                                        | How                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Unit         | Sliding window maths, window edges, rejected hits not counted, reset                                                                        | `MemoryStore` with a fake clock                                                |
| Unit         | Breaker: open after 5, half-open after 30 s, only one probe, closes on success                                                              | Fake clock, fake operation                                                     |
| **Contract** | `MemoryStore` and `RedisStore` give the same answers                                                                                        | **One shared test suite run against both**, the Redis one against `redis-test` |
| Unit         | Resilient store falls back when Redis throws, and uses Redis again after recovery                                                           | Fake Redis store that fails on demand                                          |
| Concurrency  | 50 parallel hits with limit 10 allow exactly 10                                                                                             | Against real Redis                                                             |
| API          | Headers present; 6th login → 429 with `Retry-After`; success clears the key; other emails unaffected; same reply on limited forgot-password | Supertest, store passed in through `createApp(deps)`                           |
| API          | Redis unreachable (pointed at a closed port): limits still apply                                                                            | Supertest                                                                      |
| Web          | 429 shows the message and does not trigger a refresh                                                                                        | Vitest + MSW                                                                   |

**Tests make many requests from one IP.** Under `NODE_ENV=test`, `config/deps.ts` multiplies every limit by 1,000 (`relaxed()` in `policies.ts`) and counts in memory; the rate-limit tests pass their own policies and store. The end-to-end server multiplies every limit but `login` by 100 and counts in the test Redis, database 1 (the API tests use database 0), so browser tests never hit a limit by accident, and one browser test checks that the 6th wrong password shows the message.

## 7. Phases

Each phase is one red commit (tests) and one green commit (code), unless it is setup only.

### RL0: Redis setup (setup only)

- `redis`, `redis-cache` and `redis-test` in `docker-compose.yml` ([overview](overview.md)).
- `ioredis` in `apps/api`. `REDIS_URL`, `REDIS_CACHE_URL` and `TRUST_PROXY` in `constants/env.ts` and `.env.example`.
- `config/redis.ts`: one function per use (limiter, cache, queue), each with its own options.
- CI: `redis-test` service in both jobs, `TEST_REDIS_URL` in the Vitest config.
- **Done when:** CI is green and `docker compose up -d --wait` starts all services.

### RL1: Circuit breaker

- **Red:** the breaker tests in section 6.
- **Green:** `utils/resilience/circuitBreaker.ts`.

### RL2: Memory store

- **Red:** the algorithm tests, written as a reusable contract suite (`describeRateLimitStore(makeStore)`).
- **Green:** `MemoryStore`, including the key cap and sweep.

### RL3: Redis store

- **Red:** run the same contract suite against `RedisStore`; add the concurrency test.
- **Green:** the Lua script and `RedisStore`.

### RL4: Resilient store

- **Red:** fallback, recovery and "one probe at a time" tests.
- **Green:** `ResilientStore` (Redis behind the breaker, memory as the fallback). `config/deps.ts` builds it, or a plain `MemoryStore` when `REDIS_URL` is unset.

### RL5: Middleware and client IP

- **Red:** headers, 429 body and `Retry-After`, key fallback to IP, `trust proxy` and IPv6 `/64` tests.
- **Green:** `middleware/rateLimit.ts`, `app.set('trust proxy', …)`.

### RL6: Policies on the routes

- **Red:** API tests for every row of the policy table, the login reset, hashed email keys and the identical forgot-password reply.
- **Green:** `policies.ts` and the route wiring. The end-to-end server gets generous policies.

### RL7: Frontend

- **Red:** web tests for the message and for no refresh on 429; one Playwright test for the 6th wrong password.
- **Green:** `apiError.ts`, `http.ts`.

### RL8: Docs

- decisions.md: the policy table and the algorithm choice. architecture.md: the new folders. README: Redis in the setup steps.

**Done when:** all tests pass with and without Redis running, and a deployed login is limited by the user's real IP.

**Status:** RL0–RL8 done (audit group 2, batch B). Left for the deploy: `TRUST_PROXY` on Render and the `req.ip` check in §4.

## 8. Trade-offs and limits

- **While Redis is down, each API process counts on its own.** With two processes, an attacker gets up to twice the limit for those minutes. That is the price of staying up.
- **The counter is an estimate** inside one window. It can be off by a request or two; it can never allow double the limit.
- **Limits are per IP for guests.** A whole office behind one address shares `api` and `login-ip`. The numbers are set high enough for that; `login` (IP + email) stays strict.
- **No account lockout.** Locking an account lets an attacker lock out a real user on purpose. Slowing guesses per IP + email gives the protection without that risk.
