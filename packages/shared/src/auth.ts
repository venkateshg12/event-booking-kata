import { z } from 'zod';

// The messages are sent to whoever called the API, and the web forms show
// them as they are, so they are written for people.
const EMAIL_RULE = 'Enter a valid email address';
const emailField = z
  .string(EMAIL_RULE)
  .trim()
  .toLowerCase()
  .pipe(z.email(EMAIL_RULE).max(255, 'Email is too long'));

const newPasswordField = z
  .string('Password must be at least 8 characters long')
  .min(8, { message: 'Password must be at least 8 characters long' })
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'Password is too long',
  });

export const credentialSchema = z.object({
  email: emailField,
  password: newPasswordField,
  userAgent: z.string('The user agent must be text').optional(),
});

const nameField = (max: number) =>
  z.string('Enter your name').trim().min(1).max(max, 'Name is too long');

export const credentialsDataSchema = credentialSchema.extend({
  name: nameField(255),
});

export type CredentialSchema = z.infer<typeof credentialsDataSchema>;

// register schema
const registerFieldsSchema = credentialSchema.extend({
  name: nameField(100),
  confirmPassword: z.string('Confirm your password').min(1),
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
  password: z
    .string('Password is required')
    .min(1, { message: 'Password is required' })
    .max(255, 'Password is too long'),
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

export const googleAuthSchema = z.object({
  credential: z.string('Google sign-in sent no credential').min(1),
});
