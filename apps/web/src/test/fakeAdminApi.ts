import type { PageMeta, PublicEvent } from '@event-booking/shared';
import { http } from 'msw';

import { failReply, okReply, pageReply } from './envelope';
import { server } from './server';

type Sent = { path: string; params: Record<string, string> };

type Options = {
  meta?: Partial<PageMeta>; // e.g. { page: 2, totalPages: 3 } for the pager
  list?: (sent: Sent) => Response | Promise<Response>;
  create?: (body: Record<string, unknown>) => Response | Promise<Response>;
  update?: (id: string, body: Record<string, unknown>) => Response | Promise<Response>;
  addSeats?: (id: string, body: { seats: number }) => Response | Promise<Response>;
  remove?: (id: string) => Response | Promise<Response>;
};

// A tiny fake of the event endpoints an admin uses. By default every call works
// like the real API: create adds an event, update changes it (never its seats),
// add-seats raises the seats, delete removes the event. `state` is live: a test
// can change `state.events` to play "something changed on the server", and read
// every call that was made.
export function fakeAdminApi(initial: PublicEvent[], options: Options = {}) {
  const state = {
    events: initial,
    lists: [] as Sent[], // every GET /api/events and /api/events/search
    creates: [] as Record<string, unknown>[],
    updates: [] as { id: string; body: Record<string, unknown> }[],
    seatAdds: [] as { id: string; body: { seats: number } }[],
    deletes: [] as string[],
  };

  const list = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const sent = { path: url.pathname, params: Object.fromEntries(url.searchParams) };
    state.lists.push(sent);
    return options.list ? options.list(sent) : pageReply(state.events, options.meta);
  };

  const find = (id: string) => state.events.find((event) => event.id === id);
  const change = (id: string, changes: Partial<PublicEvent>) =>
    (state.events = state.events.map((event) =>
      event.id === id ? { ...event, ...changes } : event,
    ));

  server.use(
    http.get('/api/events', list),
    http.get('/api/events/search', list),
    http.post('/api/events', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      state.creates.push(body);
      if (options.create) return options.create(body);

      const { seatsAvailable, ...rest } = body;
      const created = {
        id: `evt-new-${state.creates.length}`,
        ...rest,
        seatsAvailable,
      } as PublicEvent;
      state.events = [...state.events, created];
      return okReply(created, { status: 201 });
    }),
    http.put('/api/events/:id', async ({ params, request }) => {
      const id = String(params.id);
      const body = (await request.json()) as Record<string, unknown>;
      state.updates.push({ id, body });
      if (options.update) return options.update(id, body);

      const event = find(id);
      if (!event) return failReply(404, { message: 'Event not found' });
      change(id, body as Partial<PublicEvent>);
      return okReply(find(id));
    }),
    http.post('/api/events/:id/add-seats', async ({ params, request }) => {
      const id = String(params.id);
      const body = (await request.json()) as { seats: number };
      state.seatAdds.push({ id, body });
      if (options.addSeats) return options.addSeats(id, body);

      const event = find(id);
      if (!event) return failReply(404, { message: 'Event not found' });
      change(id, { seatsAvailable: event.seatsAvailable + body.seats });
      return okReply(find(id));
    }),
    http.delete('/api/events/:id', ({ params }) => {
      const id = String(params.id);
      state.deletes.push(id);
      if (options.remove) return options.remove(id);

      if (!find(id)) return failReply(404, { message: 'Event not found' });
      state.events = state.events.filter((event) => event.id !== id);
      return okReply(null);
    }),
    // One event's page, in case a test opens it.
    http.get('/api/events/:id', ({ params }) => {
      if (params.id === 'search') return;
      const event = find(String(params.id));
      return event ? okReply(event) : failReply(404, { message: 'Event not found' });
    }),
  );

  return state;
}
