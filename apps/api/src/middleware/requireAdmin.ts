import type { RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { FORBIDDEN } from '../constants/http.js';
import { appAssert } from '../utils/errors/appAssert.js';

// Must come after authenticate, which sets req.role.
export const requireAdmin: RequestHandler = (req, _res, next) => {
  appAssert(req.role === 'ADMIN', FORBIDDEN, 'Admins only', appErrorCode.Forbidden);
  next();
};
