import { Router, type RequestHandler } from 'express';

import { createAdminController } from '../controllers/admin.controller.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import type { AdminService } from '../services/admin.service.js';

// Mounted at /api/admin. Everything here is for admins, so the check is on the
// router: a route added later can't be left open by mistake.
export function createAdminRouter(admin: AdminService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createAdminController(admin);

  router.use(authenticate, requireAdmin);
  router.get('/events', controller.events);
  router.get('/stats', controller.stats);

  return router;
}
