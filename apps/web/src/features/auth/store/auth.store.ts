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

// Read one value at a time, so a component re-renders only when it changes.
export const useCurrentUser = () => useAuthStore((state) => state.user);
export const useSessionStatus = () => useAuthStore((state) => state.status);
export const useIsAdmin = () => useAuthStore((state) => state.user?.role === 'ADMIN');
