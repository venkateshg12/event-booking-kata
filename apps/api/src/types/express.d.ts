import type { Role } from './auth.types.js';

declare global {
  // Filled in by the authenticate middleware.
  namespace Express {
    interface Request {
      userId?: string;
      sessionId?: string;
      role?: Role;
    }
  }
}

export {};
