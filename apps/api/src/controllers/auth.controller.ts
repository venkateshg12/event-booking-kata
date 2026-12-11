import { registerSchema } from '@event-booking/shared';

import { CREATED } from '../constants/http.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { catchError } from '../utils/errors/catchError.js';

export const createAuthController = (auth: AuthService) => ({
  register: catchError(async (req, res) => {
    // Throws a ZodError on bad input; errorHandler turns it into a 400.
    const data = registerSchema.parse(req.body);
    const user = await auth.register(data);
    res.status(CREATED).json(ok(user));
  }),
});
