import type { PublicUser } from '@event-booking/shared';

export const makeUser = (overrides: Partial<PublicUser> = {}): PublicUser => ({
  id: 'user-1',
  name: 'Asha Rao',
  email: 'asha@example.com',
  role: 'USER',
  hasPassword: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...overrides,
});
