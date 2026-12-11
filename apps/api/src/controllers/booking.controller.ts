import { bookTicketsSchema, myBookingsSchema } from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { CREATED, OK } from '../constants/http.js';
import type { BookingService } from '../services/booking.service.js';
import { ok } from '../utils/api/apiEnvelope.js';

type BookingController = Record<'list' | 'book' | 'cancel', RequestHandler>;

// authenticate has already set req.userId on every booking route.
export const createBookingController = (bookings: BookingService): BookingController => ({
  list: async (req, res) => {
    const { tab } = myBookingsSchema.parse(req.query);
    res.status(OK).json(ok(await bookings.list(req.userId!, tab)));
  },

  book: async (req, res) => {
    const { eventId, tickets } = bookTicketsSchema.parse(req.body);
    res.status(CREATED).json(ok(await bookings.book(req.userId!, eventId, tickets)));
  },

  cancel: async (req, res) => {
    res.status(OK).json(ok(await bookings.cancel(req.userId!, String(req.params.id))));
  },
});
