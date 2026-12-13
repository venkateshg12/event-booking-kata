import type { ApiEnvelope, LoginInSchema, PublicUser, RegisterSchema } from '@event-booking/shared';

import { http } from '@/lib/http';

// Creates the account and emails an activation link. Does not log in.
export const register = async (body: RegisterSchema) =>
  (await http.post<ApiEnvelope<PublicUser>>('/auth/register', body)).data.data;

export const login = async (body: LoginInSchema) =>
  (await http.post<ApiEnvelope<PublicUser>>('/auth/login', body)).data.data;

// Works for both sign-in and sign-up.
export const googleLogin = async (credential: string) =>
  (await http.post<ApiEnvelope<PublicUser>>('/auth/google', { credential })).data.data;

// The link in the activation email. Success also logs the user in.
export const verifyEmail = async (token: string) =>
  (await http.post<ApiEnvelope<PublicUser>>(`/auth/verify/${encodeURIComponent(token)}`)).data.data;

// Who is logged in, or null for a guest. 401 only when the access token has
// expired and can be refreshed.
export const getSessionUser = async () =>
  (await http.get<ApiEnvelope<{ user: PublicUser | null }>>('/auth/session')).data.data.user;

// Ends this device's session on the server and clears its cookies.
export const logout = async () => {
  await http.post('/auth/logout');
};

// Same reply whether or not the account exists.
export const forgotPassword = async (email: string) => {
  await http.post('/auth/password/forgot', { email });
};

// Also logs out every other device.
export const resetPassword = async ({ token, password }: { token: string; password: string }) => {
  await http.post(`/auth/password/reset/${encodeURIComponent(token)}`, { password });
};
