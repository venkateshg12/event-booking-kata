// Where to go after logging in. Only paths on our own site are allowed, so a
// link like /login?redirect=//evil.com can't send people to another website
// ("//evil.com" and "/\evil.com" both mean another site to a browser).
export const safeRedirect = (value: string | null, fallback = '/events') =>
  value && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')
    ? value
    : fallback;
