import type { EventSort, EventTime } from '@event-booking/shared';

import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { orderBy, searchWhere, type EventFilters, type EventRecord } from './event.repository.js';

// The confirmed bookings of one event, added up (E15).
export type Sales = { ticketsSold: number; revenue: number; confirmedBookings: number };

export type EventWithSales = EventRecord & Sales;

export interface AdminRepository {
  /** One page of the upcoming or past events that match (E10, E14, E18), each with its sales. */
  search(
    filters: EventFilters,
    time: EventTime,
    now: Date,
    skip: number,
    take: number,
    sort: EventSort,
  ): Promise<{ events: EventWithSales[]; total: number }>;
  /** Every upcoming or past, not deleted event with its sales, for the totals. */
  all(time: EventTime, now: Date): Promise<EventWithSales[]>;
}

const NO_SALES: Sales = { ticketsSold: 0, revenue: 0, confirmedBookings: 0 };

// One grouped query for all the events at once, not one per event.
const withSales = async (
  tx: Prisma.TransactionClient,
  events: EventRecord[],
  bookings: Prisma.BookingWhereInput,
): Promise<EventWithSales[]> => {
  const groups = await tx.booking.groupBy({
    by: ['eventId'],
    where: { ...bookings, status: 'CONFIRMED' },
    _sum: { tickets: true, totalPrice: true },
    _count: { _all: true },
  });
  const sales = new Map(
    groups.map((group) => [
      group.eventId,
      {
        ticketsSold: group._sum.tickets ?? 0,
        revenue: group._sum.totalPrice ?? 0,
        confirmedBookings: group._count._all,
      },
    ]),
  );
  return events.map((event) => ({ ...event, ...(sales.get(event.id) ?? NO_SALES) }));
};

export const prismaAdminRepository = (prisma: PrismaClient): AdminRepository => {
  // Seats and sales are two reads. In one snapshot they are from the same
  // moment, so a booking between them is never counted twice or not at all.
  const atOneMoment = <T>(read: (tx: Prisma.TransactionClient) => Promise<T>) =>
    prisma.$transaction(read, { isolationLevel: 'RepeatableRead' });

  return {
    search: (filters, time, now, skip, take, sort) =>
      atOneMoment(async (tx) => {
        const where = searchWhere(filters, now, time);
        const events = await tx.event.findMany({
          where,
          orderBy: orderBy(sort, time),
          skip,
          take,
        });
        const total = await tx.event.count({ where });
        const ids = events.map((event) => event.id);
        return { events: await withSales(tx, events, { eventId: { in: ids } }), total };
      }),

    all: (time, now) =>
      atOneMoment(async (tx) => {
        const where = searchWhere({}, now, time);
        const events = await tx.event.findMany({ where });
        return withSales(tx, events, { event: where });
      }),
  };
};
