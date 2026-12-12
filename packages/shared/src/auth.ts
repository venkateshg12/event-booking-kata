import { z } from 'zod';

const emailField = z.string().trim().toLowerCase().pipe(z.email().max(255));

const newPasswordField = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters long' })
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'Password is too long',
  });

export const credentialSchema = z.object({
  email: emailField,
  password: newPasswordField,
  userAgent: z.string().optional(),
});

export const credentialsDataSchema = credentialSchema.extend({
  name: z.string().min(1).max(255),
});

export type CredentialSchema = z.infer<typeof credentialsDataSchema>;

// register schema
const registerFieldsSchema = credentialSchema.extend({
  name: z.string().trim().min(1).max(100),
  confirmPassword: z.string().min(1),
});

export const registerSchema = registerFieldsSchema.refine(
  (data) => data.password === data.confirmPassword,
  {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  },
);
export type RegisterSchema = z.infer<typeof registerSchema>;

// Login schema
export const loginInSchema = credentialSchema.extend({
  password: z.string().min(1, { message: 'Password is required' }).max(255),
});
export type LoginInSchema = z.infer<typeof loginInSchema>;

// What the API sends back about a user. Never includes the password or its hash.
export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
  createdAt: string; // ISO 8601: JSON sends dates as text
};

// Used by "resend activation link" and "forgot password".
export const emailSchema = z.object({ email: emailField });

export const resetPasswordSchema = z.object({ password: newPasswordField });

export const googleAuthSchema = z.object({ credential: z.string().min(1) });
