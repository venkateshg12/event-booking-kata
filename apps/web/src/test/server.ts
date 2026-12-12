import { setupServer } from 'msw/node';

import { defaultHandlers } from './handlers';

// Fakes the API in tests. A test can change one reply with server.use(...);
// resetHandlers() after each test goes back to the defaults.
export const server = setupServer(...defaultHandlers);
