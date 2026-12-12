import { Router, type RequestHandler } from 'express';

import { createBookingController } from '../controllers/booking.controller.js';
import type { BookingService } from '../services/booking.service.js';

// Mounted at /api, with the paths the brief names. Users and admins can both
// book; every route needs a login.
export function createBookingRouter(
  bookings: BookingService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createBookingController(bookings);

  router.post('/events/:id/book', authenticate, controller.book);
  router.get('/bookings/me', authenticate, controller.list);
  router.post('/bookings/:id/cancel', authenticate, controller.cancel);

  return router;
}
