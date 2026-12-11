import { z } from 'zod';

/**
 * Shape of a registration request. Shared by the API (to validate the body)
 * and the web app (to validate the form before sending it).
 */
export const registerSchema = z.object({
  name: z.string().trim(),
  // Stored lowercase so the same address cannot register twice in different cases.
  email: z.string().trim().toLowerCase(),
  // Never trimmed: spaces are valid characters in a password.
  password: z.string(),
});
