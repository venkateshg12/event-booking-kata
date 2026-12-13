# 5. Cache events, read seats live

## Status

Accepted

## Context

The event list, search and event page are the busiest reads and are the same for every visitor. Their seat counts change with every booking, and an old count invites people to book seats that are gone.

## Decision

Redis caches events without their seat counts. Each reply reads seats and confirmed tickets for those events in one indexed query. Keys carry a version number that create, update and delete increase, so old entries are never read again. Lists live for 60 seconds and single events for 5 minutes, both with some jitter.

## Consequences

- Bookings never clear the cache, so it stays useful when it matters.
- Seat counts are never old.
- Every cached read still makes one small query.
- If Redis misses a version increase, old details can show until they expire. A deleted event never shows, because the seat query leaves it out.
