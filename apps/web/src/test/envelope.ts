import type { ApiEnvelope, ApiErrorItem } from '@event-booking/shared';
import { HttpResponse } from 'msw';

// Replies shaped like the real API's ok() and fail(). Typed as plain
// Responses, so one handler can return either.
export const okReply = <T>(data: T, init?: ResponseInit): Response =>
  HttpResponse.json<ApiEnvelope<T>>({ status: 'success', data }, init);

export const failReply = (status: number, ...errors: ApiErrorItem[]): Response =>
  HttpResponse.json<ApiEnvelope<null>>({ status: 'error', data: null, errors }, { status });
