import type { BookingStatus, BookingTab } from '@event-booking/shared';

import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type NewBooking = {
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  bookedAt: Date;
};

export type BookingRecord = NewBooking & {
  id: string;
  status: BookingStatus;
  cancelledAt: Date | null;
  event: { id: string; code: string; name: string; venue: string; startsAt: Date };
};

export interface BookingRepository {
  /** Takes the seats and saves the booking. Returns null if not enough seats are left. */
  create(data: NewBooking): Promise<BookingRecord | null>;
  findById(id: string): Promise<BookingRecord | null>;
  /** Cancels and gives the seats back. Returns null if it was already cancelled. */
  cancel(id: string, cancelledAt: Date): Promise<BookingRecord | null>;
  /** The user's bookings in one tab, newest first. */
  listByUser(userId: string, tab: BookingTab, now: Date): Promise<BookingRecord[]>;
}

// Every booking comes back with the details of its event.
const include = {
  event: { select: { id: true, code: true, name: true, venue: true, startsAt: true } },
} as const;

const tabFilter = (tab: BookingTab, now: Date): Prisma.BookingWhereInput => {
  switch (tab) {
    case 'upcoming':
      return { status: 'CONFIRMED', event: { startsAt: { gt: now } } };
    case 'past':
      return { status: 'CONFIRMED', event: { startsAt: { lte: now } } };
    case 'cancelled':
      return { status: 'CANCELLED' };
    case 'all':
      return {};
  }
};

export const prismaBookingRepository = (prisma: PrismaClient): BookingRepository => ({
  create: ({ userId, eventId, tickets, totalPrice, bookedAt }) =>
    prisma.$transaction(async (tx) => {
      // One conditional update: "take n seats only where at least n are left".
      // Two people booking at once can't both get the last seats: Postgres
      // makes the second update wait, then checks the condition again.
      const { count } = await tx.event.updateMany({
        where: { id: eventId, deletedAt: null, seatsAvailable: { gte: tickets } },
        data: { seatsAvailable: { decrement: tickets } },
      });
      if (count === 0) return null;

      return tx.booking.create({
        data: { userId, eventId, tickets, totalPrice, bookedAt },
        include,
      });
    }),

  findById: (id) => prisma.booking.findUnique({ where: { id }, include }),

  cancel: (id, cancelledAt) =>
    prisma.$transaction(async (tx) => {
      // Only one of two cancels at once can change the status, so the seats
      // are given back once.
      const { count } = await tx.booking.updateMany({
        where: { id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt },
      });
      if (count === 0) return null;

      const booking = await tx.booking.findUniqueOrThrow({ where: { id }, include });
      await tx.event.update({
        where: { id: booking.eventId },
        data: { seatsAvailable: { increment: booking.tickets } },
      });
      return booking;
    }),

  listByUser: (userId, tab, now) =>
    prisma.booking.findMany({
      where: { userId, ...tabFilter(tab, now) },
      // `id` breaks ties between bookings made at the same moment.
      orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
      include,
    }),
});
