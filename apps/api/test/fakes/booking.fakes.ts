import { randomUUID } from 'node:crypto';

import type {
  BookingRecord,
  BookingRepository,
} from '../../src/repositories/booking.repository.js';
import type { BookingDeps } from '../../src/services/booking.service.js';
import { createFakeEventDeps } from './event.fakes.js';

// In-memory versions of everything the booking service needs.
// Bookings change the seats of the fake events, like the real database does.
export function createFakeBookingDeps() {
  const eventFakes = createFakeEventDeps();
  const records: Array<BookingRecord & { idempotencyKey?: string }> = [];

  const findEvent = (id: string) => eventFakes.records.find((event) => event.id === id)!;
  const copy = (booking: BookingRecord) => ({ ...booking, event: { ...booking.event } });

  const bookings: BookingRepository = {
    // Takes the seats only if enough are left, all in one step. A repeated
    // Idempotency-Key returns the earlier booking, as the unique index does.
    async create({ userId, eventId, tickets, totalPrice, bookedAt, idempotencyKey }) {
      const earlier =
        idempotencyKey &&
        records.find(
          (record) => record.userId === userId && record.idempotencyKey === idempotencyKey,
        );
      if (earlier) return { status: 'existing', booking: copy(earlier) };

      const event = eventFakes.records.find((record) => record.id === eventId);
      if (!event || event.deletedAt) return { status: 'refused', reason: 'notFound' };
      if (event.startsAt <= bookedAt) return { status: 'refused', reason: 'started' };
      if (event.seatsAvailable < tickets) return { status: 'refused', reason: 'noSeats' };
      event.seatsAvailable -= tickets;

      const { id, code, name, venue, startsAt } = event;
      const booking: BookingRecord = {
        id: randomUUID(),
        userId,
        eventId,
        tickets,
        totalPrice,
        status: 'CONFIRMED',
        bookedAt,
        cancelledAt: null,
        event: { id, code, name, venue, startsAt },
      };
      records.push({ ...booking, idempotencyKey });
      return { status: 'created', booking: copy(booking) };
    },
    async findByIdempotencyKey(userId, idempotencyKey) {
      const booking = records.find(
        (record) => record.userId === userId && record.idempotencyKey === idempotencyKey,
      );
      return booking ? copy(booking) : null;
    },
    async findById(id) {
      const booking = records.find((record) => record.id === id);
      return booking ? copy(booking) : null;
    },
    // Gives the seats back only if the booking was still confirmed.
    async cancel(id, cancelledAt) {
      const booking = records.find((record) => record.id === id);
      if (!booking || booking.status !== 'CONFIRMED') return null;
      Object.assign(booking, { status: 'CANCELLED', cancelledAt });
      findEvent(booking.eventId).seatsAvailable += booking.tickets;
      return copy(booking);
    },
    // The tabs and the order are tested against the real database.
    async listByUser(userId, _tab, _now, skip, take) {
      const mine = records.filter((booking) => booking.userId === userId);
      return { bookings: mine.slice(skip, skip + take).map(copy), total: mine.length };
    },
  };

  const deps: BookingDeps = {
    events: eventFakes.deps.events,
    bookings,
    clock: eventFakes.deps.clock,
  };

  return {
    deps,
    events: eventFakes.records,
    bookings: records,
    now: eventFakes.now,
    advanceTime: eventFakes.advanceTime,
  };
}
