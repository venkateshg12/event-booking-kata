// Every path in one place, so a renamed route changes here only.
export const paths = {
  home: '/',
  events: '/events',
  bookings: '/bookings',
  adminEvents: '/admin/events',
  register: '/register',
  // `redirect` is where to go after logging in (see safeRedirect).
  login: ({ redirect }: { redirect?: string } = {}) =>
    redirect ? `/login?${new URLSearchParams({ redirect })}` : '/login',
};
