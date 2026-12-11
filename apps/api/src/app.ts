import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';

import { createDeps } from './config/deps.js';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createAuthService, type AuthDeps } from './services/auth.service.js';

/**
 * Builds the Express application without starting a server, so tests can
 * call it directly through Supertest.
 */
export function createApp(deps: AuthDeps = createDeps()): Express {
  const app = express();

  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const auth = createAuthService(deps);
  app.use('/api/auth', createAuthRouter(auth, authenticate(deps.sessions, deps.clock)));

  // Must come last: unknown URLs, then every error.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
