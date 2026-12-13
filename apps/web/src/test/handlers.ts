import { http } from 'msw';

import { okReply, pageReply } from './envelope';

// Replies every test gets unless it asks for others with server.use(...).
// The events list is public, and many tests only pass through My bookings:
// by default both lists are empty.
export const defaultHandlers = [
  http.get('/api/events', () => pageReply([])),
  http.get('/api/events/search', () => pageReply([])),
  http.get('/api/admin/events', () => pageReply([])),
  http.get('/api/bookings/me', () => pageReply([], { pageSize: 10, totalPages: 0 })),
];
