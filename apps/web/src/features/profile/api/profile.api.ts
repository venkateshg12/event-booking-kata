import type { ApiEnvelope, ChangePasswordSchema, PublicUser } from '@event-booking/shared';

import { http } from '@/lib/http';

// Both act on whoever is logged in; the server takes the user from the cookie.

export const updateName = async (name: string) =>
  (await http.patch<ApiEnvelope<PublicUser>>('/auth/me', { name })).data.data;

export const changePassword = async (body: ChangePasswordSchema) => {
  await http.post('/auth/password/change', body);
};
