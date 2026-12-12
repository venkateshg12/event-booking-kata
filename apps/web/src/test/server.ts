import { setupServer } from 'msw/node';

import { defaultHandlers } from './handlers';

// Fakes the API in tests. A test can change one reply with server.use(...);
// resetHandlers() after each test goes back to the defaults.
export const server = setupServer(...defaultHandlers);

// Requests no handler answered. setup.ts fails the test that left one here.
export const unplanned: string[] = [];
server.events.on('request:unhandled', ({ request }) => {
  unplanned.push(`${request.method} ${request.url}`);
});
