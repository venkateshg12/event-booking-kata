import { changePasswordSchema } from '@event-booking/shared';
import { z } from 'zod';

// The API takes no Confirm field, so the match is checked here, in the browser.
export const changePasswordFormSchema = changePasswordSchema
  .extend({ confirmPassword: z.string().min(1, 'Confirm your new password') })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ChangePasswordForm = z.input<typeof changePasswordFormSchema>;
