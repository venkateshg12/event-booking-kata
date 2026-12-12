import type { PublicEvent } from '@event-booking/shared';
import { http } from 'msw';

import { failReply, okReply, pageReply } from './envelope';
import { makeBooking } from './factories/booking';
import { server } from './server';

type Options = {
  // Answers POST /api/events/:id/book. By default the booking works and takes the seats.
  book?: (body: { tickets: number }) => Response | Promise<Response>;
  // Answers GET /api/events/:id. By default the event, as it is right now.
  detail?: () => Response | Promise<Response>;
};

// A tiny fake of the event and booking endpoints for one event. `state` is
// live: a test can change `state.event` to play "someone else booked", and
// read how often each endpoint was called.
export function fakeEventApi(initial: PublicEvent, options: Options = {}) {
  const state = {
    event: initial,
    detailGets: 0,
    listGets: 0,
    bookings: [] as unknown[], // the body of each booking request
    keys: [] as Array<string | null>, // the Idempotency-Key header of each
  };

  const list = () => {
    state.listGets += 1;
    return pageReply([state.event]);
  };

  server.use(
    http.get('/api/events', list),
    http.get('/api/events/search', list),
    http.get('/api/events/:id', ({ params }) => {
      if (params.id === 'search') return; // not an id: let the search handler answer
      state.detailGets += 1;
      if (params.id !== state.event.id) return failReply(404, { message: 'Event not found' });
      return options.detail ? options.detail() : okReply(state.event);
    }),
    http.post('/api/events/:id/book', async ({ request, params }) => {
      if (params.id !== state.event.id) return failReply(404, { message: 'Event not found' });
      const body = (await request.json()) as { tickets: number };
      state.bookings.push(body);
      state.keys.push(request.headers.get('Idempotency-Key'));
      if (options.book) return options.book(body);

      state.event = { ...state.event, seatsAvailable: state.event.seatsAvailable - body.tickets };
      return okReply(
        makeBooking({ tickets: body.tickets, totalPrice: state.event.price * body.tickets }),
        { status: 201 },
      );
    }),
  );

  return state;
}
