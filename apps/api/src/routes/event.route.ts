import { Router, type RequestHandler } from 'express';

import { createEventController } from '../controllers/event.controller.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import type { EventService } from '../services/event.service.js';

// Mounted at /api/events
export function createEventRouter(events: EventService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createEventController(events);

  // Every event route needs a login.
  router.use(authenticate);

  router.get('/', controller.list);
  router.get('/search', controller.search);
  router.post('/', requireAdmin, controller.create);
  router.put('/:id', requireAdmin, controller.update);
  router.delete('/:id', requireAdmin, controller.remove);
  router.post('/:id/add-seats', requireAdmin, controller.addSeats);

  return router;
}
