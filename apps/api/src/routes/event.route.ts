import { Router, type RequestHandler } from 'express';

import { createEventController } from '../controllers/event.controller.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import type { EventService } from '../services/event.service.js';

// Mounted at /api/events
export function createEventRouter(events: EventService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createEventController(events);

  // Anyone can browse (E12): the reply is the same for everyone.
  router.get('/', controller.list);
  router.get('/search', controller.search);
  // After /search, so "search" is never read as an id.
  router.get('/:id', controller.get);

  // Admins only. authenticate comes first, so a guest gets 401, not 403.
  router.post('/', authenticate, requireAdmin, controller.create);
  router.put('/:id', authenticate, requireAdmin, controller.update);
  router.delete('/:id', authenticate, requireAdmin, controller.remove);
  router.post('/:id/add-seats', authenticate, requireAdmin, controller.addSeats);

  return router;
}
