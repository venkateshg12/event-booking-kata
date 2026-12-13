import { beforeEach, describe, expect, it } from 'vitest';

import { createBookingService } from '../../src/services/booking.service.js';
import { createFakeBookingDeps } from '../fakes/booking.fakes.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const ASHA = 'user-asha';
const RAVI = 'user-ravi';

let fakes: ReturnType<typeof createFakeBookingDeps>;
let bookings: ReturnType<typeof createBookingService>;

beforeEach(() => {
  fakes = createFakeBookingDeps();
  bookings = createBookingService(fakes.deps);
});

// An event 30 days away, with 100 seats at ₹500 (50000 paise).
const createEvent = (changes: object = {}) =>
  fakes.deps.events.create({
    code: 'ROCK-2027',
    name: 'Rock Night',
    venue: 'Palace Grounds',
    category: 'concert',
    startsAt: new Date(fakes.now().getTime() + 30 * DAY_MS),
    price: 50000,
    seatsAvailable: 100,
    ...changes,
  });

const seatsLeft = () => fakes.events[0]?.seatsAvailable;

describe('book', () => {
  it('creates a confirmed booking with the total price and the time (B6)', async () => {
    const event = await createEvent();

    const booking = await bookings.book(ASHA, event.id, 3);

    expect(booking).toMatchObject({
      tickets: 3,
      totalPrice: 150000,
      status: 'CONFIRMED',
      bookedAt: fakes.now().toISOString(),
      event: { id: event.id, code: 'ROCK-2027', name: 'Rock Night' },
    });
    expect(seatsLeft()).toBe(97);
  });

  it('books a free event for 0', async () => {
    const event = await createEvent({ price: 0 });

    await expect(bookings.book(ASHA, event.id, 2)).resolves.toMatchObject({ totalPrice: 0 });
  });

  it('lets the same user book the same event again, as a separate booking (B2)', async () => {
    const event = await createEvent();

    const first = await bookings.book(ASHA, event.id, 2);
    const second = await bookings.book(ASHA, event.id, 2);

    expect(second.id).not.toBe(first.id);
    expect(fakes.bookings).toHaveLength(2);
    expect(seatsLeft()).toBe(96);
  });

  it('can take exactly the seats that are left', async () => {
    const event = await createEvent({ seatsAvailable: 3 });

    await bookings.book(ASHA, event.id, 3);

    expect(seatsLeft()).toBe(0);
  });

  it('rejects more tickets than the seats left with 409, and keeps the seats (B1)', async () => {
    const event = await createEvent({ seatsAvailable: 2 });

    await expect(bookings.book(ASHA, event.id, 3)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Not enough seats left',
    });
    expect(seatsLeft()).toBe(2);
    expect(fakes.bookings).toHaveLength(0);
  });

  it('rejects an event that has started with 409 (B4)', async () => {
    const event = await createEvent();
    // Exactly the start time already counts as started.
    fakes.advanceTime(30 * DAY_MS);

    await expect(bookings.book(ASHA, event.id, 1)).rejects.toMatchObject({
      statusCode: 409,
      message: 'This event has already started',
    });
    expect(seatsLeft()).toBe(100);
  });

  it('rejects a deleted event with 404', async () => {
    const event = await createEvent();
    await fakes.deps.events.softDelete(event.id, fakes.now());

    await expect(bookings.book(ASHA, event.id, 1)).rejects.toMatchObject({
      statusCode: 404,
      message: 'Event not found',
    });
  });

  it('rejects an event that does not exist with 404', async () => {
    await expect(bookings.book(ASHA, 'missing-id', 1)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('cancel', () => {
  it('cancels the booking and gives the seats back (B7)', async () => {
    const event = await createEvent();
    const { id } = await bookings.book(ASHA, event.id, 4);

    const cancelled = await bookings.cancel(ASHA, id);

    expect(cancelled).toMatchObject({ id, status: 'CANCELLED' });
    expect(seatsLeft()).toBe(100);
  });

  it("rejects someone else's booking with 403 (B7)", async () => {
    const event = await createEvent();
    const { id } = await bookings.book(ASHA, event.id, 4);

    await expect(bookings.cancel(RAVI, id)).rejects.toMatchObject({ statusCode: 403 });
    expect(fakes.bookings[0]?.status).toBe('CONFIRMED');
    expect(seatsLeft()).toBe(96);
  });

  it('rejects cancelling twice with 409, and gives the seats back only once (B7)', async () => {
    const event = await createEvent();
    const { id } = await bookings.book(ASHA, event.id, 4);
    await bookings.cancel(ASHA, id);

    await expect(bookings.cancel(ASHA, id)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Booking is already cancelled',
    });
    expect(seatsLeft()).toBe(100);
  });

  it('rejects cancelling once the event has started with 409 (B7)', async () => {
    const event = await createEvent();
    const { id } = await bookings.book(ASHA, event.id, 4);
    fakes.advanceTime(30 * DAY_MS);

    await expect(bookings.cancel(ASHA, id)).rejects.toMatchObject({
      statusCode: 409,
      message: 'This event has already started',
    });
    expect(fakes.bookings[0]?.status).toBe('CONFIRMED');
  });

  it('rejects a booking that does not exist with 404', async () => {
    await expect(bookings.cancel(ASHA, 'missing-id')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Booking not found',
    });
  });
});

describe('list', () => {
  it("returns only the user's own bookings (B9)", async () => {
    const event = await createEvent();
    await bookings.book(ASHA, event.id, 1);
    await bookings.book(RAVI, event.id, 2);

    const mine = await bookings.list(ASHA, 'all', 1);

    expect(mine.bookings.map((booking) => booking.tickets)).toEqual([1]);
    expect(mine.meta).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
  });
});
