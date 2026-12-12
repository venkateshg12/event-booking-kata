import { QueryClient } from '@tanstack/react-query';

import { toApiError } from './apiError';

// The app's one query client (docs/frontend/03-data-layer.md §6).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // lists and details count as fresh for 30 seconds
      refetchOnWindowFocus: true, // coming back to the tab updates seat counts
      retry: (failures, error) => {
        const { status } = toApiError(error);
        // Only no reply or a server error is worth another try; never a 4xx.
        return (status === null || status >= 500) && failures < 2;
      },
    },
    mutations: { retry: false }, // never send a booking twice by accident
  },
});
