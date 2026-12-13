import { searchEventsSchema } from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { OK } from '../constants/http.js';
import type { AdminService } from '../services/admin.service.js';
import { ok } from '../utils/api/apiEnvelope.js';

type AdminController = Record<'events' | 'stats', RequestHandler>;

export const createAdminController = (admin: AdminService): AdminController => ({
  // The same filters, sort and pages as search.
  events: async (req, res) => {
    const query = searchEventsSchema.parse(req.query);
    const { events, meta } = await admin.events(query);
    res.status(OK).json(ok(events, meta));
  },

  stats: async (_req, res) => {
    res.status(OK).json(ok(await admin.stats()));
  },
});
