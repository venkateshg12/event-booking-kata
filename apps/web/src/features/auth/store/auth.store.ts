import type { PublicUser } from '@event-booking/shared';
import { create } from 'zustand';

// 'loading' until the first /me answer, so "not known yet" and "guest" differ.
export type SessionStatus = 'loading' | 'ready';

type AuthState = {
  user: PublicUser | null;
  status: SessionStatus;
  setUser: (user: PublicUser) => void;
  clearUser: () => void;
};

// Only the user's details. The tokens stay in httpOnly cookies.
// To log out, call clearSession(), which also empties the query cache.
export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'loading',
  setUser: (user) => set({ user, status: 'ready' }),
  clearUser: () => set({ user: null, status: 'ready' }),
}));
