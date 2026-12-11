import type { BookingTab, PublicBooking } from '@event-booking/shared';

import { CONFLICT, FORBIDDEN, NOT_FOUND } from '../constants/http.js';
import type { BookingRecord, BookingRepository } from '../repositories/booking.repository.js';
import type { EventRepository } from '../repositories/event.repository.js';
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';

export type BookingDeps = {
  events: EventRepository;
  bookings: BookingRepository;
  clock: Clock;
};

const NOT_ENOUGH_SEATS = 'Not enough seats left';
const STARTED = 'This event has already started';

const toPublicBooking = (booking: BookingRecord): PublicBooking => ({
  id: booking.id,
  tickets: booking.tickets,
  totalPrice: booking.totalPrice,
  status: booking.status,
  bookedAt: booking.bookedAt.toISOString(),
  cancelledAt: booking.cancelledAt?.toISOString() ?? null,
  event: { ...booking.event, startsAt: booking.event.startsAt.toISOString() },
});

export function createBookingService({ events, bookings, clock }: BookingDeps) {
  return {
    async book(userId: string, eventId: string, tickets: number) {
      const now = clock();
      const event = await events.findById(eventId);
      appAssert(event && !event.deletedAt, NOT_FOUND, 'Event not found');
      appAssert(event.startsAt > now, CONFLICT, STARTED);
      // A quick, friendly check. The database makes the final decision.
      appAssert(event.seatsAvailable >= tickets, CONFLICT, NOT_ENOUGH_SEATS);

      // The price is copied into the booking, so a later price change never affects it.
      const booking = await bookings.create({
        userId,
        eventId,
        tickets,
        totalPrice: event.price * tickets,
        bookedAt: now,
      });
      appAssert(booking, CONFLICT, NOT_ENOUGH_SEATS);
      return toPublicBooking(booking);
    },

    async cancel(userId: string, bookingId: string) {
      const booking = await bookings.findById(bookingId);
      appAssert(booking, NOT_FOUND, 'Booking not found');
      appAssert(booking.userId === userId, FORBIDDEN, 'This is not your booking');
      appAssert(booking.status === 'CONFIRMED', CONFLICT, 'Booking is already cancelled');
      appAssert(booking.event.startsAt > clock(), CONFLICT, STARTED);

      // Null means another request cancelled it first.
      const cancelled = await bookings.cancel(bookingId, clock());
      appAssert(cancelled, CONFLICT, 'Booking is already cancelled');
      return toPublicBooking(cancelled);
    },

    async list(userId: string, tab: BookingTab) {
      const found = await bookings.listByUser(userId, tab, clock());
      return found.map(toPublicBooking);
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
