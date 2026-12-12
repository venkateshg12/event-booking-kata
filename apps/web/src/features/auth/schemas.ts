import { resetPasswordSchema } from '@event-booking/shared';
import { z } from 'zod';

type Issue = { code?: string; path?: PropertyKey[] };

// Plain messages for the shared schemas' default ones ("Too small: expected
// string to have >=1 characters"). Messages the shared schema sets itself,
// like the password rules, win over these (Zod's order), so client and
// server say the same thing.
const messages: Record<string, Record<string, string>> = {
  name: { too_small: 'Enter your name', too_big: 'Name is too long' },
  email: { invalid_format: 'Enter a valid email address', too_big: 'Email is too long' },
  confirmPassword: { too_small: 'Confirm your password' },
};

// Pass as zodResolver's second argument.
export const friendlyErrors = {
  error: (issue: Issue) => {
    const field = String(issue.path?.[0] ?? '');
    return issue.code ? messages[field]?.[issue.code] : undefined;
  },
};

// DESIGN §5.5 has a Confirm field; the API takes only `password`, so the
// match is checked here, in the browser.
export const resetPasswordFormSchema = resetPasswordSchema
  .extend({ confirmPassword: z.string().min(1) })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ResetPasswordForm = z.input<typeof resetPasswordFormSchema>;
