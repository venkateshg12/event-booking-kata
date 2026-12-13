# 4. Send email through a transactional outbox

## Status

Accepted

## Context

Saving a booking and then adding an email job can lose the email: the server can crash, or Redis can be down, between the two. Sending inside the request makes the user wait for Gmail.

## Decision

Booking, cancelling and deleting an event with bookings write an outbox row, holding ids only, in the same transaction as the change. A relay claims rows with `SKIP LOCKED`, adds them to BullMQ under the row id and marks them sent. Workers read fresh data by id and record each sent email.

Activation and password emails go straight to the queue, since the user can ask for them again.

## Consequences

- A committed booking always has its email request, and a rolled-back one has none.
- Failed sends are retried, and nothing personal is kept in Redis.
- An extra table, a relay process and a nightly cleanup to maintain.
- Delivery is at least once: a crash between Gmail's answer and the record can send one email twice.
