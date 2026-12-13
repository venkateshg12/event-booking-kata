import type { BookingTab, PublicBooking } from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { DB_MAX_INT } from '../constants/db.js';
import { CONFLICT, FORBIDDEN, NOT_FOUND, UNPROCESSABLE_CONTENT } from '../constants/http.js';
import type {
  BookingRecord,
  BookingRefusal,
  BookingRepository,
} from '../repositories/booking.repository.js';
import type { EventRepository } from '../repositories/event.repository.js';
import { pageMeta } from '../utils/api/pageMeta.js';
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { AppError } from '../utils/errors/appError.js';

export type BookingDeps = {
  events: EventRepository;
  bookings: BookingRepository;
  clock: Clock;
};

export const BOOKINGS_PAGE_SIZE = 10; // B10
const NOT_ENOUGH_SEATS = 'Not enough seats left';
const STARTED = 'This event has already started';
const EVENT_NOT_FOUND = 'Event not found';

const refusals: Record<BookingRefusal, [typeof NOT_FOUND | typeof CONFLICT, string]> = {
  notFound: [NOT_FOUND, EVENT_NOT_FOUND],
  started: [CONFLICT, STARTED],
  noSeats: [CONFLICT, NOT_ENOUGH_SEATS],
};

const toPublicBooking = (booking: BookingRecord): PublicBooking => ({
  id: booking.id,
  tickets: booking.tickets,
  totalPrice: booking.totalPrice,
  status: booking.status,
  bookedAt: booking.bookedAt.toISOString(),
  cancelledAt: booking.cancelledAt?.toISOString() ?? null,
  event: { ...booking.event, startsAt: booking.event.startsAt.toISOString() },
});

// `created` is false when an Idempotency-Key repeat returned an earlier booking.
export type BookingResult = { booking: PublicBooking; created: boolean };

export function createBookingService({ events, bookings, clock }: BookingDeps) {
  // A repeat must ask for the same thing: the same key for another event or
  // count is a client bug, and returning the old booking would hide it.
  const replay = (earlier: BookingRecord, eventId: string, tickets: number): BookingResult => {
    appAssert(
      earlier.eventId === eventId && earlier.tickets === tickets,
      UNPROCESSABLE_CONTENT,
      'This Idempotency-Key was already used for a different booking',
      appErrorCode.IdempotencyKeyReused,
    );
    return { booking: toPublicBooking(earlier), created: false };
  };

  async function place(
    userId: string,
    eventId: string,
    tickets: number,
    idempotencyKey?: string,
  ): Promise<BookingResult> {
    // The quick answer for a repeat. Two repeats at once can both miss it;
    // the database's unique key catches those (below).
    if (idempotencyKey) {
      const earlier = await bookings.findByIdempotencyKey(userId, idempotencyKey);
      if (earlier) return replay(earlier, eventId, tickets);
    }

    const now = clock();
    const event = await events.findById(eventId);
    appAssert(event && !event.deletedAt, NOT_FOUND, EVENT_NOT_FOUND);
    appAssert(event.startsAt > now, CONFLICT, STARTED);
    // A quick, friendly check. The database makes the final decision.
    appAssert(event.seatsAvailable >= tickets, CONFLICT, NOT_ENOUGH_SEATS);

    // The price is copied into the booking, so a later price change never
    // affects it. An event older than the price limit could overflow.
    const totalPrice = event.price * tickets;
    appAssert(
      totalPrice <= DB_MAX_INT,
      CONFLICT,
      'This booking costs more than we can take at once',
    );

    const result = await bookings.create({
      userId,
      eventId,
      tickets,
      totalPrice,
      bookedAt: now,
      idempotencyKey,
    });
    switch (result.status) {
      case 'created':
        return { booking: toPublicBooking(result.booking), created: true };
      case 'existing':
        return replay(result.booking, eventId, tickets);
      case 'refused':
        throw new AppError(...refusals[result.reason]);
    }
  }

  return {
    async book(userId: string, eventId: string, tickets: number) {
      return (await place(userId, eventId, tickets)).booking;
    },

    // With an Idempotency-Key: a repeat returns the first booking.
    bookOnce: (userId: string, eventId: string, tickets: number, idempotencyKey: string) =>
      place(userId, eventId, tickets, idempotencyKey),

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

    async list(userId: string, tab: BookingTab, page: number) {
      const skip = (page - 1) * BOOKINGS_PAGE_SIZE;
      const found = await bookings.listByUser(userId, tab, clock(), skip, BOOKINGS_PAGE_SIZE);
      return {
        bookings: found.bookings.map(toPublicBooking),
        meta: pageMeta(page, BOOKINGS_PAGE_SIZE, found.total),
      };
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
