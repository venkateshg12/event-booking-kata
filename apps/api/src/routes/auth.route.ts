import { Router, type RequestHandler } from 'express';

import { createAuthController } from '../controllers/auth.controller.js';
import type { RouteLimits } from '../middleware/routeLimits.js';
import type { AuthService } from '../services/auth.service.js';

// Mounted at /api/auth. Each limit runs before the controller, so invalid
// requests count too (backend/rate-limiting §2).
export function createAuthRouter(
  auth: AuthService,
  authenticate: RequestHandler,
  limits: RouteLimits,
): Router {
  const router = Router();
  const controller = createAuthController(auth);

  router.post('/register', limits.register, controller.register);
  router.post('/login', ...limits.login, controller.login);
  router.post('/google', limits.google, controller.google);
  // "resend" must come before ":token", or it would be read as a token.
  router.post('/verify/resend', ...limits.resendActivation, controller.resendActivation);
  router.post('/verify/:token', limits.token, controller.verifyEmail);
  router.post('/password/forgot', ...limits.forgotPassword, controller.forgotPassword);
  router.post('/password/reset/:token', limits.token, controller.resetPassword);
  router.post('/refresh', limits.refresh, controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/session', controller.session);
  router.get('/me', authenticate, controller.me);
  router.patch('/me', authenticate, controller.updateName);
  // Limited per user: it can be used to guess the current password.
  router.post('/password/change', authenticate, limits.passwordChange, controller.changePassword);

  return router;
}
