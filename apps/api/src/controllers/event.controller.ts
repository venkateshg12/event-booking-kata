import {
  addSeatsSchema,
  createEventSchema,
  searchEventsSchema,
  updateEventSchema,
} from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { CREATED, OK } from '../constants/http.js';
import type { EventService } from '../services/event.service.js';
import { ok } from '../utils/api/apiEnvelope.js';

type Handler = 'list' | 'search' | 'get' | 'create' | 'update' | 'remove' | 'addSeats';

type EventController = Record<Handler, RequestHandler>;

export const createEventController = (events: EventService): EventController => ({
  // The list takes only a page number and a sort; filters are for /search.
  list: async (req, res) => {
    const query = searchEventsSchema.parse({ page: req.query.page, sort: req.query.sort });
    const { events: found, meta } = await events.search(query);
    res.status(OK).json(ok(found, meta));
  },

  search: async (req, res) => {
    const query = searchEventsSchema.parse(req.query);
    const { events: found, meta } = await events.search(query);
    res.status(OK).json(ok(found, meta));
  },

  get: async (req, res) => {
    res.status(OK).json(ok(await events.get(String(req.params.id))));
  },

  create: async (req, res) => {
    const data = createEventSchema.parse(req.body);
    res.status(CREATED).json(ok(await events.create(data)));
  },

  update: async (req, res) => {
    const data = updateEventSchema.parse(req.body);
    res.status(OK).json(ok(await events.update(String(req.params.id), data)));
  },

  remove: async (req, res) => {
    await events.remove(String(req.params.id));
    res.status(OK).json(ok(null));
  },

  addSeats: async (req, res) => {
    const { seats } = addSeatsSchema.parse(req.body);
    res.status(OK).json(ok(await events.addSeats(String(req.params.id), seats)));
  },
});
