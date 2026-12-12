import type { ApiEnvelope, ApiErrorItem } from '@event-booking/shared';

// Every response has the same shape, so the frontend always knows where to look.
// The types live in @event-booking/shared, so the web app reads the same shape.
export const ok = <T, M = undefined>(data: T, meta?: M): ApiEnvelope<T, M> => ({
  status: 'success',
  data,
  meta,
});

export const fail = (...errors: ApiErrorItem[]): ApiEnvelope<null> => ({
  status: 'error',
  data: null,
  errors,
});
