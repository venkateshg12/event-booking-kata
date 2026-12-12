import type { ApiEnvelope, PublicUser } from '@event-booking/shared';

import { http } from '@/lib/http';

// The logged-in user. 401 when there is no session.
export const getMe = async () => (await http.get<ApiEnvelope<PublicUser>>('/auth/me')).data.data;

// Ends this device's session on the server and clears its cookies.
export const logout = async () => {
  await http.post('/auth/logout');
};
