import type { ErrorRequestHandler } from 'express';
import { z } from 'zod';

import { BAD_REQUEST, INTERNAL_SERVER_ERROR } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, REFRESH_PATH } from '../utils/auth/cookies.js';
import { AppError } from '../utils/errors/appError.js';

// Express only treats this as an error handler if it has all four arguments.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  // A failed refresh means the login is over: remove the dead cookies.
  if (req.originalUrl === REFRESH_PATH) clearAuthCookies(res);

  // Invalid input: one entry per field, so forms can show each message.
  if (error instanceof z.ZodError) {
    const errors = error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(BAD_REQUEST).json(fail(...errors));
    return;
  }

  // A broken business rule, thrown by appAssert.
  if (error instanceof AppError) {
    res.status(error.statusCode).json(fail({ message: error.message, code: error.errorCode }));
    return;
  }

  // express.json() could not read the body.
  if (error?.type === 'entity.parse.failed') {
    res.status(BAD_REQUEST).json(fail({ message: 'Invalid JSON' }));
    return;
  }

  // Anything else is a bug: log it, but never leak details to the client.
  console.error(error);
  res.status(INTERNAL_SERVER_ERROR).json(fail({ message: 'Something went wrong' }));
};
