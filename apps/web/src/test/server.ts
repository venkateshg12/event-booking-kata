import { setupServer } from 'msw/node';

// Fakes the API in tests. Each feature adds its handlers; a test can
// change one reply with server.use(...).
export const server = setupServer();
