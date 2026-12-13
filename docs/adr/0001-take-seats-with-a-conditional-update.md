# 1. Take seats with one conditional update

## Status

Accepted

## Context

Several people can ask for the last seats of an event at the same moment. Reading the seat count, checking it and then writing it lets two requests both pass the check, so more seats are sold than exist.

## Decision

A booking runs in one transaction. It inserts the booking and its outbox row, then takes the seats with one update that applies only where the event is not deleted, has not started and has at least that many seats left. If no row changes, the transaction is rolled back and the request is refused with 404 or 409. The service also checks first, to give a clear message, but the update decides.

Cancelling works the same way: the status changes only where it is still confirmed, and seats come back only if that changed a row. The database also has CHECK constraints on seats and tickets.

## Consequences

- Seats cannot be oversold, whatever the number of API processes, because PostgreSQL makes the second update wait and check again.
- No lock service or seat holds are needed.
- Bookings for one event queue on that event's row.
- A booking takes seats at once. There is no hold while someone decides or pays.
