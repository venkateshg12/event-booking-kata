// Every path in one place, so a renamed route changes here only.

// `redirect` is where to go after logging in (see safeRedirect).
const withRedirect =
  (path: string) =>
  ({ redirect }: { redirect?: string } = {}) =>
    redirect ? `${path}?${new URLSearchParams({ redirect })}` : path;

export const paths = {
  home: '/',
  events: '/events',
  bookings: '/bookings',
  adminEvents: '/admin/events',
  login: withRedirect('/login'),
  register: withRedirect('/register'), // kept for the "Go to login" after sign-up
  forgotPassword: '/forgot-password',
};
