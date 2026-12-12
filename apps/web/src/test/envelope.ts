import type { ApiEnvelope, ApiErrorItem } from '@event-booking/shared';
import { HttpResponse } from 'msw';

// Replies shaped like the real API's ok() and fail().
export const okReply = <T>(data: T, init?: ResponseInit) =>
  HttpResponse.json<ApiEnvelope<T>>({ status: 'success', data }, init);

export const failReply = (status: number, ...errors: ApiErrorItem[]) =>
  HttpResponse.json<ApiEnvelope<null>>({ status: 'error', data: null, errors }, { status });
