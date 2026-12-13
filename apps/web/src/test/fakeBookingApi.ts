import type { PublicBooking } from '@event-booking/shared';
import { http } from 'msw';

import { failReply, okReply, pageReply } from './envelope';
import { server } from './server';

type Options = {
  // Answers POST /api/bookings/:id/cancel. By default the booking is cancelled.
  cancel?: (id: string) => Response | Promise<Response>;
  // Runs after a default cancel worked, e.g. to give the seats back to a fake event.
  onCancel?: (booking: PublicBooking) => void;
  // Answers GET /api/bookings/me. By default the real API's rules for each tab.
  list?: (tab: string, page: number) => Response | Promise<Response>;
};

export const CANCELLED_AT = '2026-12-12T08:00:00.000Z'; // 12 Dec in Asia/Kolkata

// A tiny fake of the My bookings endpoints. It follows the real API: each tab
// filters the way the repository does, and the newest booking comes first.
// `state` is live: a test can change `state.bookings` to play "something changed
// on the server", and read what was asked.
export function fakeBookingApi(initial: PublicBooking[], options: Options = {}) {
  const state = {
    bookings: initial,
    tabs: [] as string[], // the ?tab= of every list request
    pages: [] as number[], // and its ?page= (1 when left out)
    cancels: [] as string[], // the id of every cancel request
    gate: null as Promise<void> | null,
    // Makes the list wait until the returned function is called.
    hold() {
      let release!: () => void;
      state.gate = new Promise<void>((resolve) => (release = resolve));
      return () => {
        state.gate = null;
        release();
      };
    },
  };

  const inTab = (booking: PublicBooking, tab: string) => {
    const started = new Date(booking.event.startsAt).getTime() <= Date.now();
    if (tab === 'upcoming') return booking.status === 'CONFIRMED' && !started;
    if (tab === 'past') return booking.status === 'CONFIRMED' && started;
    if (tab === 'cancelled') return booking.status === 'CANCELLED';
    return true;
  };

  server.use(
    http.get('/api/bookings/me', async ({ request }) => {
      const params = new URL(request.url).searchParams;
      const tab = params.get('tab') ?? 'all';
      const page = Number(params.get('page') ?? 1);
      state.tabs.push(tab);
      state.pages.push(page);
      await state.gate;
      if (options.list) return options.list(tab, page);

      const items = state.bookings
        .filter((booking) => inTab(booking, tab))
        .sort((a, b) => b.bookedAt.localeCompare(a.bookedAt) || b.id.localeCompare(a.id));
      return pageReply(items.slice((page - 1) * 10, page * 10), {
        page,
        pageSize: 10,
        total: items.length,
        totalPages: Math.ceil(items.length / 10),
      });
    }),
    http.post('/api/bookings/:id/cancel', async ({ params }) => {
      const id = String(params.id);
      state.cancels.push(id);
      if (options.cancel) return options.cancel(id);

      const booking = state.bookings.find((item) => item.id === id);
      if (!booking) return failReply(404, { message: 'Booking not found' });
      if (booking.status === 'CANCELLED') {
        return failReply(409, { message: 'Booking is already cancelled' });
      }

      const cancelled: PublicBooking = {
        ...booking,
        status: 'CANCELLED',
        cancelledAt: CANCELLED_AT,
      };
      state.bookings = state.bookings.map((item) => (item.id === id ? cancelled : item));
      options.onCancel?.(cancelled);
      return okReply(cancelled);
    }),
  );

  return state;
}
