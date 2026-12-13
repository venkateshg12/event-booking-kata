# 6. Keep working when Redis is down

## Status

Accepted

## Context

Redis holds rate limit counts, job queues and the cache. None of them is the record of what was booked, and an outage should not stop people booking.

## Decision

Every use of Redis has a fallback. The rate limiter switches to counting in memory behind a circuit breaker and tries Redis again after 30 seconds. A cache failure is a miss. Email requests wait as outbox rows. Without `REDIS_URL` at all, limits stay in memory and jobs run in the API process. Queues and cache use separate instances, because a queue must never evict and a cache should.

## Consequences

- A Redis outage does not fail requests, and a fresh clone needs only PostgreSQL to work.
- While Redis is down, limits count per process and emails are delayed.
- Two paths exist for limits, caching and jobs, and both are tested.
