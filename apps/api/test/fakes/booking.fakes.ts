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
  const records: BookingRecord[] = [];

  const findEvent = (id: string) => eventFakes.records.find((event) => event.id === id)!;
  const copy = (booking: BookingRecord) => ({ ...booking, event: { ...booking.event } });

  const bookings: BookingRepository = {
    // Takes the seats only if enough are left, all in one step.
    async create({ userId, eventId, tickets, totalPrice, bookedAt }) {
      const event = findEvent(eventId);
      if (event.seatsAvailable < tickets) return null;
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
      records.push(booking);
      return copy(booking);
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
    listByUser: async (userId) => records.filter((booking) => booking.userId === userId).map(copy),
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
