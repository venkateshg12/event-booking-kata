import { resetPasswordSchema } from '@event-booking/shared';
import { z } from 'zod';

// DESIGN §5.5 has a Confirm field; the API takes only `password`, so the
// match is checked here, in the browser.
export const resetPasswordFormSchema = resetPasswordSchema
  .extend({ confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ResetPasswordForm = z.input<typeof resetPasswordFormSchema>;
