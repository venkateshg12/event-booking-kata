// Query keys for the admin pages (see events.ts for why they live in lib).
export const adminKeys = {
  all: ['admin'] as const,
  events: (query: object) => [...adminKeys.all, 'events', query] as const,
  stats: (query: object) => [...adminKeys.all, 'stats', query] as const,
};
