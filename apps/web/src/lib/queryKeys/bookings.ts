// Query keys for bookings (see events.ts for why they live in lib).
export const bookingKeys = {
  all: ['bookings'] as const,
  lists: () => [...bookingKeys.all, 'list'] as const,
  list: (tab: string) => [...bookingKeys.lists(), tab] as const,
};
