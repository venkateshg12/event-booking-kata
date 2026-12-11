import { Router, type RequestHandler } from 'express';

import { createAuthController } from '../controllers/auth.controller.js';
import type { AuthService } from '../services/auth.service.js';

// Mounted at /api/auth
export function createAuthRouter(auth: AuthService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createAuthController(auth);

  router.post('/register', controller.register);
  router.post('/login', controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);

  return router;
}
