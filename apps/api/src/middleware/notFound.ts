import type { RequestHandler } from 'express';

import { NOT_FOUND } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';

export const notFound: RequestHandler = (_req, res) => {
  res.status(NOT_FOUND).json(fail({ message: 'Route not found' }));
};
