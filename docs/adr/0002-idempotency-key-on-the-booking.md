# 2. Store the idempotency key on the booking

## Status

Accepted

## Context

A double click, or a retry after the reply was lost, must not book twice. The brief has no rule for this, and clients that send nothing extra must keep working.

## Decision

The booking route takes an optional `Idempotency-Key` header. The key is stored on the booking and is unique per user. The booking row is inserted first in the transaction, so a second request with the same key waits on the unique index, fails and is answered with the first booking (200). The same key with another event or ticket count is refused with 422.

## Consequences

- The database settles repeats, even several at the same moment.
- A refused booking rolls back and does not use up its key.
- Without the header every request books, as the brief describes.
- Keys never expire. A separate table with a time limit would have needed a cleanup job.
