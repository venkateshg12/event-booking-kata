import type { BookingTab } from '@event-booking/shared';
import { useQuery } from '@tanstack/react-query';

import { bookingQueries } from '../api/bookings.queries';

// The logged-in user's bookings in one tab.
export const useMyBookings = (tab: BookingTab) => useQuery(bookingQueries.list(tab));
