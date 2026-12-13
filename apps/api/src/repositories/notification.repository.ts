import type { BookingStatus } from '@event-booking/shared';

import type { PrismaClient } from '../generated/prisma/client.js';

// What the email jobs read, fresh, by id (backend/background-jobs §3).
type Person = { name: string; email: string };
type EventDetails = { name: string; venue: string; startsAt: Date };

export type BookingEmailData = {
  status: BookingStatus;
  tickets: number;
  totalPrice: number;
  user: Person;
  event: EventDetails;
};

export type EventCancelledEmailData = {
  user: Person;
  event: EventDetails;
  bookings: { tickets: number; totalPrice: number }[];
};

export interface NotificationReads {
  bookingEmail(bookingId: string): Promise<BookingEmailData | null>;
  /**
   * The bookings of one user that deleting the event cancelled (they carry
   * the event's deletedAt as cancelledAt); null if there are none.
   */
  eventCancelledEmail(eventId: string, userId: string): Promise<EventCancelledEmailData | null>;
  /**
   * The users whose bookings deleting the event cancelled, each once, in id
   * order, after `after`; null if the event is not deleted.
   */
  cancelledBookers(eventId: string, after: string | null, take: number): Promise<string[] | null>;
}

const eventSelect = { name: true, venue: true, startsAt: true } as const;

export const prismaNotificationRepository = (prisma: PrismaClient): NotificationReads => {
  const deletedAt = async (eventId: string) =>
    (await prisma.event.findUnique({ where: { id: eventId }, select: { deletedAt: true } }))
      ?.deletedAt ?? null;

  return {
    bookingEmail: (bookingId) =>
      prisma.booking.findUnique({
        where: { id: bookingId },
        select: {
          status: true,
          tickets: true,
          totalPrice: true,
          user: { select: { name: true, email: true } },
          event: { select: eventSelect },
        },
      }),

    async eventCancelledEmail(eventId, userId) {
      const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { ...eventSelect, deletedAt: true },
      });
      if (!event?.deletedAt) return null;
      const bookings = await prisma.booking.findMany({
        where: { eventId, userId, status: 'CANCELLED', cancelledAt: event.deletedAt },
        orderBy: { bookedAt: 'asc' },
        select: { tickets: true, totalPrice: true },
      });
      if (bookings.length === 0) return null;
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      });
      if (!user) return null;
      return {
        user,
        event: { name: event.name, venue: event.venue, startsAt: event.startsAt },
        bookings,
      };
    },

    // GROUP BY, so each user counts once before the page is cut.
    async cancelledBookers(eventId, after, take) {
      const at = await deletedAt(eventId);
      if (!at) return null;
      const groups = await prisma.booking.groupBy({
        by: ['userId'],
        where: {
          eventId,
          status: 'CANCELLED',
          cancelledAt: at,
          ...(after === null ? {} : { userId: { gt: after } }),
        },
        orderBy: { userId: 'asc' },
        take,
      });
      return groups.map((group) => group.userId);
    },
  };
};
