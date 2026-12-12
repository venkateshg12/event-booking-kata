import type { ApiEnvelope, ApiErrorItem, PageMeta } from '@event-booking/shared';
import { HttpResponse } from 'msw';

// Replies shaped like the real API's ok() and fail(). Typed as plain
// Responses, so one handler can return either.
export const okReply = <T>(data: T, init?: ResponseInit): Response =>
  HttpResponse.json<ApiEnvelope<T>>({ status: 'success', data }, init);

export const failReply = (status: number, ...errors: ApiErrorItem[]): Response =>
  HttpResponse.json<ApiEnvelope<null>>({ status: 'error', data: null, errors }, { status });

// A page of a list, like the API's ok(items, meta). 12 a page (E9).
export const pageReply = <T>(items: T[], meta: Partial<PageMeta> = {}): Response =>
  HttpResponse.json<ApiEnvelope<T[], PageMeta>>({
    status: 'success',
    data: items,
    meta: { page: 1, pageSize: 12, total: items.length, totalPages: 1, ...meta },
  });
