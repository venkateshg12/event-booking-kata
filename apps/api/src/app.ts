import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';

import { createDeps, type AppDeps } from './config/deps.js';
import { OK, SERVICE_UNAVAILABLE } from './constants/http.js';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { rejectNul } from './middleware/rejectNul.js';
import { requireAdmin } from './middleware/requireAdmin.js';
import { createRouteLimits } from './middleware/routeLimits.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { createAdminRouter } from './routes/admin.route.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createBookingRouter } from './routes/booking.route.js';
import { createDashboardRouter, DASHBOARD_PATH } from './routes/dashboard.route.js';
import { createEventRouter } from './routes/event.route.js';
import { createAdminService } from './services/admin.service.js';
import { createAuthService } from './services/auth.service.js';
import { createBookingService } from './services/booking.service.js';
import { createEventService } from './services/event.service.js';
import { readiness } from './utils/health/readiness.js';

/**
 * Builds the Express application without starting a server, so tests can
 * call it directly through Supertest.
 */
export function createApp(deps: AppDeps = createDeps()): Express {
  const app = express();

  // Says nothing about the server software (helmet removes the header too,
  // but only on replies that pass through it).
  app.disable('x-powered-by');
  // The number of proxies in front (Vercel, Render), so req.ip is the user's
  // address and not the last proxy's. Never `true` (backend/rate-limiting §4).
  app.set('trust proxy', deps.trustProxy);
  app.use(securityHeaders);
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // What each dependency is doing (backend/background-jobs J7). 503 only when the
  // database is down: everything else has a fallback.
  app.get('/api/health/ready', async (_req, res) => {
    const report = await readiness({ ...deps.health, queue: deps.jobs?.ping ?? deps.health.queue });
    res.setHeader('Cache-Control', 'no-store');
    res.status(report.status === 'down' ? SERVICE_UNAVAILABLE : OK).json(report);
  });

  const limits = createRouteLimits(deps.rateLimits.store, deps.rateLimits.policies);
  app.use('/api', limits.api);
  // After the limit, so these requests are counted like any other.
  app.use(rejectNul);

  const auth = createAuthService({ ...deps, jobQueue: deps.jobs?.jobQueue });
  const requireLogin = authenticate(deps.sessions, deps.clock);
  app.use(DASHBOARD_PATH, requireLogin, requireAdmin, createDashboardRouter(deps.jobs?.queues));
  // After the dashboard, which lives under /api/admin too.
  app.use('/api/admin', createAdminRouter(createAdminService(deps), requireLogin));
  app.use('/api/auth', createAuthRouter(auth, requireLogin, limits));
  app.use('/api/events', createEventRouter(createEventService(deps), requireLogin, limits));
  app.use('/api', createBookingRouter(createBookingService(deps), requireLogin, limits));

  // Must come last: unknown URLs, then every error.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
