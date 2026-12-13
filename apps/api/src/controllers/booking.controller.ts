import {
  bookTicketsSchema,
  IDEMPOTENCY_KEY_HEADER,
  idempotencyKeySchema,
  myBookingsSchema,
} from '@event-booking/shared';
import type { RequestHandler } from 'express';
import { z } from 'zod';

import { CREATED, OK } from '../constants/http.js';
import type { BookingService } from '../services/booking.service.js';
import { ok } from '../utils/api/apiEnvelope.js';

type BookingController = Record<'list' | 'book' | 'cancel', RequestHandler>;

// The header is optional. Parsed as an object, so a bad key is reported
// under the header's name, like a bad field.
const headersSchema = z.object({ [IDEMPOTENCY_KEY_HEADER]: idempotencyKeySchema.optional() });

// authenticate has already set req.userId on every booking route.
export const createBookingController = (bookings: BookingService): BookingController => ({
  list: async (req, res) => {
    const { tab, page = 1 } = myBookingsSchema.parse(req.query);
    const { bookings: found, meta } = await bookings.list(req.userId!, tab, page);
    res.status(OK).json(ok(found, meta));
  },

  // The event is in the URL; an eventId in the body is ignored.
  book: async (req, res) => {
    const { [IDEMPOTENCY_KEY_HEADER]: key } = headersSchema.parse({
      [IDEMPOTENCY_KEY_HEADER]: req.get(IDEMPOTENCY_KEY_HEADER),
    });
    const { tickets } = bookTicketsSchema.parse(req.body);
    const eventId = String(req.params.id);

    if (key === undefined) {
      res.status(CREATED).json(ok(await bookings.book(req.userId!, eventId, tickets)));
      return;
    }
    // A repeat answers 200 with the first booking: nothing new was made.
    const { booking, created } = await bookings.bookOnce(req.userId!, eventId, tickets, key);
    res.status(created ? CREATED : OK).json(ok(booking));
  },

  cancel: async (req, res) => {
    res.status(OK).json(ok(await bookings.cancel(req.userId!, String(req.params.id))));
  },
});
