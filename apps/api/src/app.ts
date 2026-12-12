import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';

import { createDeps, type AppDeps } from './config/deps.js';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { securityHeaders } from './middleware/securityHeaders.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createBookingRouter } from './routes/booking.route.js';
import { createEventRouter } from './routes/event.route.js';
import { createAuthService } from './services/auth.service.js';
import { createBookingService } from './services/booking.service.js';
import { createEventService } from './services/event.service.js';

/**
 * Builds the Express application without starting a server, so tests can
 * call it directly through Supertest.
 */
export function createApp(deps: AppDeps = createDeps()): Express {
  const app = express();

  // Says nothing about the server software (helmet removes the header too,
  // but only on replies that pass through it).
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const auth = createAuthService(deps);
  const requireLogin = authenticate(deps.sessions, deps.clock);
  app.use('/api/auth', createAuthRouter(auth, requireLogin));
  app.use('/api/events', createEventRouter(createEventService(deps), requireLogin));
  app.use('/api', createBookingRouter(createBookingService(deps), requireLogin));

  // Must come last: unknown URLs, then every error.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
