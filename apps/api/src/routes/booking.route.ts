import { Router, type RequestHandler } from 'express';

import { createBookingController } from '../controllers/booking.controller.js';
import type { BookingService } from '../services/booking.service.js';

// Mounted at /api/bookings. Users and admins can both book.
export function createBookingRouter(
  bookings: BookingService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createBookingController(bookings);

  router.use(authenticate);

  router.get('/', controller.list);
  router.post('/', controller.book);
  router.post('/:id/cancel', controller.cancel);

  return router;
}
