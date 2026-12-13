import { Router, type RequestHandler } from 'express';

import { createBookingController } from '../controllers/booking.controller.js';
import type { RouteLimits } from '../middleware/routeLimits.js';
import type { BookingService } from '../services/booking.service.js';

// Mounted at /api, with the paths the brief names. Users and admins can both
// book; every route needs a login.
export function createBookingRouter(
  bookings: BookingService,
  authenticate: RequestHandler,
  limits: RouteLimits,
): Router {
  const router = Router();
  const controller = createBookingController(bookings);

  // Booking and cancelling share one limit, per user (backend/rate-limiting §2).
  router.post('/events/:id/book', authenticate, limits.booking, controller.book);
  router.get('/bookings/me', authenticate, controller.list);
  router.post('/bookings/:id/cancel', authenticate, limits.booking, controller.cancel);

  return router;
}
