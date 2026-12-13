import type { BookingStatus, BookingTab } from '@event-booking/shared';

import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { OutboxSignal } from '../jobs/outbox/signal.js';

export type NewBooking = {
  userId: string;
  eventId: string;
  tickets: number;
  totalPrice: number;
  bookedAt: Date; // also "now": an event that has started by then is refused
  idempotencyKey?: string;
};

export type BookingRecord = Omit<NewBooking, 'idempotencyKey'> & {
  id: string;
  status: BookingStatus;
  cancelledAt: Date | null;
  event: { id: string; code: string; name: string; venue: string; startsAt: Date };
};

export type BookingRefusal = 'notFound' | 'started' | 'noSeats';

export type CreateBookingResult =
  | { status: 'created'; booking: BookingRecord }
  // The user already has a booking with this Idempotency-Key: nothing was
  // taken, and this is that booking (maybe for another event or count).
  | { status: 'existing'; booking: BookingRecord }
  | { status: 'refused'; reason: BookingRefusal };

export interface BookingRepository {
  /**
   * Takes the seats and saves the booking, in one transaction that checks
   * again that the event is there, has not started and has the seats.
   */
  create(data: NewBooking): Promise<CreateBookingResult>;
  findById(id: string): Promise<BookingRecord | null>;
  findByIdempotencyKey(userId: string, idempotencyKey: string): Promise<BookingRecord | null>;
  /** Cancels and gives the seats back. Returns null if it was already cancelled. */
  cancel(id: string, cancelledAt: Date): Promise<BookingRecord | null>;
  /** One page of the user's bookings in one tab, newest first, and how many there are. */
  listByUser(
    userId: string,
    tab: BookingTab,
    now: Date,
    skip: number,
    take: number,
  ): Promise<{ bookings: BookingRecord[]; total: number }>;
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

// Thrown inside the transaction to roll the new booking back.
class Refused extends Error {}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

// Booking and cancelling each owe an email: the outbox row is written in the
// same transaction (backend/background-jobs §3), and the relay is woken after the commit.
export const prismaBookingRepository = (
  prisma: PrismaClient,
  signal?: OutboxSignal,
): BookingRepository => {
  const findByIdempotencyKey = (userId: string, idempotencyKey: string) =>
    prisma.booking.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include,
    });

  // Why the seats could not be taken, read after the rollback.
  const whyRefused = async (eventId: string, now: Date): Promise<BookingRefusal> => {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event || event.deletedAt) return 'notFound';
    return event.startsAt <= now ? 'started' : 'noSeats';
  };

  return {
    async create({ userId, eventId, tickets, totalPrice, bookedAt, idempotencyKey }) {
      try {
        const booking = await prisma.$transaction(async (tx) => {
          // The booking goes in first, so a repeated Idempotency-Key fails
          // here: a second insert with the same key waits for the first to
          // finish, then is refused by the unique index.
          const created = await tx.booking.create({
            data: { userId, eventId, tickets, totalPrice, bookedAt, idempotencyKey },
            include,
          });
          // Before the seats are taken, so a refused booking rolls it back too.
          await tx.outboxMessage.create({
            data: { type: 'booking.confirmed', payload: { bookingId: created.id } },
          });

          // One conditional update: "take n seats only where at least n are
          // left, and the event is there and has not started". Two people
          // booking at once can't both get the last seats: Postgres makes the
          // second update wait, then checks the condition again.
          const { count } = await tx.event.updateMany({
            where: {
              id: eventId,
              deletedAt: null,
              startsAt: { gt: bookedAt },
              seatsAvailable: { gte: tickets },
            },
            data: { seatsAvailable: { decrement: tickets } },
          });
          if (count === 0) throw new Refused();
          return created;
        });
        signal?.notify();
        return { status: 'created', booking };
      } catch (error) {
        if (error instanceof Refused) {
          return { status: 'refused', reason: await whyRefused(eventId, bookedAt) };
        }
        if (idempotencyKey && isUniqueViolation(error)) {
          const earlier = await findByIdempotencyKey(userId, idempotencyKey);
          if (earlier) return { status: 'existing', booking: earlier };
        }
        throw error;
      }
    },

    findById: (id) => prisma.booking.findUnique({ where: { id }, include }),

    findByIdempotencyKey,

    async cancel(id, cancelledAt) {
      const cancelled = await prisma.$transaction(async (tx) => {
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
        await tx.outboxMessage.create({
          data: { type: 'booking.cancelled', payload: { bookingId: id } },
        });
        return booking;
      });
      if (cancelled) signal?.notify();
      return cancelled;
    },

    async listByUser(userId, tab, now, skip, take) {
      const where = { userId, ...tabFilter(tab, now) };
      const [bookings, total] = await prisma.$transaction([
        prisma.booking.findMany({
          where,
          // `id` breaks ties between bookings made at the same moment, so a
          // booking is never on two pages.
          orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
          skip,
          take,
          include,
        }),
        prisma.booking.count({ where }),
      ]);
      return { bookings, total };
    },
  };
};
