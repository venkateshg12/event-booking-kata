import { http } from 'msw';

import { pageReply } from './envelope';

// Replies every test gets unless it asks for others with server.use(...).
// The events list is public, so many pages ask for it: by default it's empty.
export const defaultHandlers = [
  http.get('/api/events', () => pageReply([])),
  http.get('/api/events/search', () => pageReply([])),
];
