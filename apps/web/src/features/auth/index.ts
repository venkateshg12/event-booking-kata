// The auth feature's public entry. Other folders import from here only.
export { UserMenu } from './components/UserMenu';
export { LoginPage } from './pages/LoginPage';
export { safeRedirect } from './session/safeRedirect';
export { clearSession, loadSession } from './session/session';
export { useAuthStore, useCurrentUser, useIsAdmin, useSessionStatus } from './store/auth.store';
export type { SessionStatus } from './store/auth.store';
