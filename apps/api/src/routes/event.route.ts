import { Router, type RequestHandler } from 'express';

import { createEventController } from '../controllers/event.controller.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import type { RouteLimits } from '../middleware/routeLimits.js';
import type { EventService } from '../services/event.service.js';

// Mounted at /api/events
export function createEventRouter(
  events: EventService,
  authenticate: RequestHandler,
  limits: RouteLimits,
): Router {
  const router = Router();
  const controller = createEventController(events);

  // Anyone can browse (E12): the reply is the same for everyone.
  router.get('/', controller.list);
  router.get('/search', controller.search);
  // After /search, so "search" is never read as an id.
  router.get('/:id', controller.get);

  // Admins only. authenticate comes first, so a guest gets 401, not 403. The
  // limit is per user, and counts a user's tries at admin routes too.
  const admin = [authenticate, limits.adminWrite, requireAdmin];
  router.post('/', ...admin, controller.create);
  router.put('/:id', ...admin, controller.update);
  router.delete('/:id', ...admin, controller.remove);
  router.post('/:id/add-seats', ...admin, controller.addSeats);

  return router;
}
