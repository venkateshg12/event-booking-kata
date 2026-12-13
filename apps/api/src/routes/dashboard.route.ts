import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import type { Queue } from 'bullmq';
import { Router, type RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { FORBIDDEN, SERVICE_UNAVAILABLE } from '../constants/http.js';
import { appAssert } from '../utils/errors/appAssert.js';

export const DASHBOARD_PATH = '/api/admin/queues';

// The dashboard is a page with its own scripts, CSS and fonts, so it can't
// work under the API's "default-src 'none'". Only here: everything from the
// API itself, inline styles (the page uses them), no Google Fonts (an
// admin's IP shouldn't go to Google), and still never in a frame.
export const DASHBOARD_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const dashboardCsp: RequestHandler = (_req, res, next) => {
  res.setHeader('Content-Security-Policy', DASHBOARD_CSP);
  next();
};

// Bull Board is read-only (no retry) or writable, and writable also means
// add, edit, clean, empty, pause and obliterate: one click could wipe emails
// not sent yet. An allow-list lets through reads and the two retry routes
// only, so an action a new Bull Board version adds is refused too.
const RETRY_FAILED = /^\/api\/queues\/[^/]+\/retry\/failed$/;
const RETRY_ONE = /^\/api\/queues\/[^/]+\/[^/]+\/retry$/;

const onlyReadsAndRetries: RequestHandler = (req, _res, next) => {
  const read = req.method === 'GET' || req.method === 'HEAD';
  const retry = req.method === 'PUT' && (RETRY_FAILED.test(req.path) || RETRY_ONE.test(req.path));
  appAssert(
    read || retry,
    FORBIDDEN,
    'The dashboard can only retry failed jobs',
    appErrorCode.Forbidden,
  );
  next();
};

// Bull Board at /api/admin/queues (backend/background-jobs §7). Mount it after
// authenticate and requireAdmin. Without Redis there are no queues to show.
export function createDashboardRouter(queues: readonly Queue[] | undefined): Router {
  const router = Router();
  if (!queues) {
    router.use(() => appAssert(false, SERVICE_UNAVAILABLE, 'The job dashboard needs Redis'));
    return router;
  }

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath(DASHBOARD_PATH);
  createBullBoard({
    // Retrying a job that already sent its email sends nothing: SentEmail
    // has its id.
    queues: queues.map((queue) => new BullMQAdapter(queue)),
    serverAdapter,
    options: { uiConfig: { boardTitle: 'Jobs' } },
  });

  router.use(dashboardCsp, onlyReadsAndRetries, serverAdapter.getRouter() as Router);
  return router;
}
