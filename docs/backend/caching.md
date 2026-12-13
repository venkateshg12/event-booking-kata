# Caching

Serves the public event list, search and event page from Redis, so the busiest reads skip the database, **without ever showing a stale seat count.**

See the [overview](overview.md) for how this fits with rate limiting and background jobs. Built after [rate limiting](rate-limiting.md), whose circuit breaker it reuses.

_Last updated: 2026-12-13_

---

## 1. What is cached, and what is not

| Read                            | Cached    | Why                                                                                                                     |
| ------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| `GET /api/events` (list)        | **Yes**   | The busiest public page. The same for every visitor.                                                                    |
| `GET /api/events/search`        | **Yes**   | Filters repeat (chips, shared links). The count query is the costly part.                                               |
| `GET /api/events/:id`           | **Yes**   | Shared links and the page users land on before booking.                                                                 |
| Seat counts                     | **Never** | They change on every booking. A stale count makes users try to book seats that are gone.                                |
| `sellingFast`                   | **Never** | Worked out from the same bookings as the seats (E16), so it changes with them.                                          |
| My bookings                     | No        | Per user, read rarely, changes on every booking and cancel. Little to gain.                                             |
| Session check in `authenticate` | No        | Logout must take effect at once (DECISIONS §4). The check is a primary-key lookup.                                      |
| Admin pages (`/api/admin/*`)    | No        | Manage events and Stats show sales, which change on every booking. They read the database, so they are never old (E15). |

## 2. The key idea: cache the event, read the seats live

An event has fields that rarely change (name, venue, date, price) and two that change with bookings (`seatsAvailable`, `sellingFast`).

```
service.search(filters)
   │
   ├─► cache.getOrSet(key, () => repository.search(...))   ← events WITHOUT seats, plus total
   │
   └─► repository.seatsFor(ids)                              ← one indexed query: seats and confirmed tickets WHERE id IN (...)
   │
   └─► merge → PublicEvent[]
```

- Booking and cancelling change only seats, so they **never invalidate the cache**. The cache stays warm during a rush of bookings, exactly when it matters.
- `seatsFor` reads the events by primary key and adds up their confirmed tickets by the `eventId` index: a few rows. Both reads are in one `REPEATABLE READ` transaction, so a booking between them can't be counted twice or missed (E15, E16).
- `add-seats` also changes only seats, so it does not invalidate either.
- `seatsFor` returns rows only for events that are **not deleted**, and the service drops a cached event with no row. So an event deleted behind the cache (its bump lost) is gone from the list at once, and its page is 404.

## 3. Invalidation: one versioned namespace

Every key contains the current **version** of the `events` namespace:

```
cache:v1:events:{version}:list:{page}
cache:v1:events:{version}:list:{sort}:{page}
cache:v1:events:{version}:search:{filters hash}:{page}
cache:v1:events:{version}:search:{filters hash}:{sort}:{page}
cache:v1:events:{version}:one:{id}
```

- **Any change to an event's cached fields** (create, update, delete) runs `cache.bump('events')`, which increments `cache:v1:ver:events`. Old keys are never read again and expire by themselves.
- Bumping is one Redis command however many keys exist. No `KEYS` or `SCAN`.
- **It closes a race** that deleting keys has: a slow request reads the old event, an admin edit deletes the key, then the slow request writes the old data back. With versions, the slow request writes under the old version, which nobody reads.
- `v1` is the **shape version**: if the cached shape changes in a deploy, it becomes `v2`, and the new code never reads old shapes.
- `description` (E17) was added without a `v2`: an entry cached before it can only be for an event that has none (writing one bumps the version), so the service reads it as `null`.
- The bump runs **after** the database change succeeds. If Redis is down at that moment, the bump is lost, and old entries live until their TTL. Every TTL below is chosen with that in mind.

**Why one namespace and not one key per event:** admin edits are rare, and one namespace makes every case right without tracking which list pages contain which event. It is the simplest design that is never wrong for longer than one TTL.

## 4. TTLs

| Entry                 | TTL          | Reason                                                                           |
| --------------------- | ------------ | -------------------------------------------------------------------------------- |
| List and search pages | 60 s ± 10 %  | Lists show upcoming events only. An event that starts drops off within a minute. |
| One event             | 5 min ± 10 % | Shows a started event too (E12), so time passing doesn't change it.              |
| Namespace version     | none         | Must never expire, or keys would be reused.                                      |

The **± 10 % jitter** stops many keys written together from expiring together and sending a burst to the database.

The list query filters on `startsAt > now`, and `now` is not in the key. So a cached page can show an event up to 60 s after it starts. Booking it is still refused by the server (B4), and the event page already shows "started".

## 5. Design

### Interface

```ts
// utils/cache/types.ts
interface Cache {
  /** The cached value, or the loader's result (which is then cached). Never throws because of Redis. */
  getOrSet<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T>;
  /** The key for this namespace's current version, or null when the version can't be read. */
  key(namespace: 'events', ...parts: string[]): Promise<string | null>;
  bump(namespace: 'events'): Promise<void>;
}
```

Implementations: `RedisCache` (real), `MemoryCache` (tests) and `NoCache` (when `REDIS_CACHE_URL` is unset: always calls the loader). The event service receives one through `EventDeps`, like the repository and the clock.

### Behaviour

- **Never throws because of Redis.** A Redis error, a timeout or an open breaker is a miss. A `null` key (version unreadable) skips the cache for that request.
- **The loader's errors are not swallowed:** a database error still reaches `errorHandler`.
- **Single flight:** if 100 requests miss the same key at once, one loader runs and the others wait for it. Per process, which is enough to stop a stampede.
- **The write is not awaited:** the response does not wait for Redis.
- **`null` (event not found) is not cached**, so a new event is never hidden by an old "not found".
- **Values are plain JSON** of the public shape without seats. Dates are ISO strings already, so there is nothing to convert back.
- **The sort (E14) is part of the key.** Soonest first, the default, is not named, so `?sort=date` shares the entry of no sort.
- **Filters are normalised before hashing:** keys sorted, empty values removed, dates as ISO, so `?venue=Hall&name=` and `?venue=Hall` share one entry, and a search with only empty filters shares the plain list's. Text keeps its case: Postgres matches ignoring case, but JavaScript and Postgres don't lowercase every letter alike, and two entries are safer than one that answers for the wrong text. Hash: SHA-256, first 16 hex characters.

### Redis client

Its own client to `redis-cache`, with `enableOfflineQueue: false` and a 100 ms command timeout. **While the client is still connecting, every call is a miss and does not count as a breaker failure**, so a burst of requests at startup doesn't open the breaker.

## 6. Testing

| Level | What                                                                                                                                                     | How                                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Unit  | `getOrSet`: hit, miss, single flight, `null` not cached, loader errors pass through, jitter in range                                                     | `RedisCache` against `redis-test`, and `MemoryCache` with the same contract suite |
| Unit  | Redis down, slow or breaker open → loader runs, no error                                                                                                 | Fake failing client                                                               |
| Unit  | Event service: second list call doesn't call `repository.search`; seats are always read live; create, update, delete bump; book, cancel, add-seats don't | Fake repository with call counters, `MemoryCache`                                 |
| Unit  | Filter normalisation: equivalent filters give the same key                                                                                               | Plain function tests                                                              |
| API   | Book a ticket → the list and the event page show the new seat count at once                                                                              | Supertest with real Redis                                                         |
| API   | Admin edits a name → the list shows it on the next request                                                                                               | Supertest                                                                         |
| API   | Admin deletes an event → it is gone from the list and its page is 404                                                                                    | Supertest                                                                         |
| API   | Cache Redis unreachable → every public read still works                                                                                                  | Supertest, cache pointed at a closed port                                         |

## 7. Phases

### C0: Cache client (setup only)

- `redis-cache` is already in compose from RL0. Add the cache client to `config/redis.ts`, with the breaker from RL1.

### C1: The cache

- **Red:** the contract suite (run against `MemoryCache` and `RedisCache`), single flight, failures as misses, versioned keys and bump.
- **Green:** `utils/cache/` (`RedisCache`, `MemoryCache`, `NoCache`, `keys.ts`).

### C2: Live seats

- **Red:** repository test for `seatsFor(ids)` against the test database; service tests that merged events carry the live seat count.
- **Green:** `EventRepository.seatsFor`; the service reads seats separately. No caching yet: this step is a refactor with tests, so it can be checked on its own.

### C3: Cached reads

- **Red:** service tests: list, search and one event use the cache; TTLs and jitter.
- **Green:** `getOrSet` in `search` and `get`; `cache` in `EventDeps` and `config/deps.ts`.

### C4: Invalidation

- **Red:** create, update and delete bump; book, cancel and add-seats don't; the API tests in section 6.
- **Green:** `cache.bump('events')` after each successful write.

### C5: Docs

- decisions.md: what is cached and why seats never are. architecture.md: `utils/cache/`.

**Browser tests:** the e2e API uses the test Redis, database 2, as its cache (set in `playwright.config.ts`, never taken from the shell). The e2e seed empties that database after it reseeds, and refuses any other Redis.

**Done (2026-12-13):** C0 to C5.

**Done when:** every test passes with and without the cache Redis, and a booking changes the seat count on the next page load.

## 8. Trade-offs and limits

- **A renamed or edited event can show its old details for up to one TTL** if Redis was down at the moment of the change, because the bump was lost. A deleted one never shows: the live seat read leaves it out (§2).
- **The demo seed writes straight to the database**, so a running API's cached list catches up within 60 s.
- **An event can stay in the list up to 60 s after it starts.** Booking it is still refused by the server.
- **Single flight is per process.** With several API processes, each may run one loader for the same key at once. That is a handful of queries, not a stampede.
- **No HTTP caching (`Cache-Control`, `ETag`) on these responses.** Browsers and Vercel would hold seat counts the server can't take back. TanStack Query already avoids repeat requests in the browser.
