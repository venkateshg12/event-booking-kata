import type { ApiEnvelope } from '@event-booking/shared';
import { isAxiosError } from 'axios';

// Every failed request, turned into one shape the pages can show.
export type ApiError = {
  status: number | null; // null: no reply at all (offline, server down)
  code?: string; // e.g. 'EMAIL_NOT_VERIFIED'
  message: string; // the text to show the user
  fieldErrors: Record<string, string>; // first message per form field
};

const GENERAL = 'Something went wrong. Please try again.';
const OFFLINE = "Can't reach the server. Check your connection.";
// A 429 from a host in front of the API (Vercel, Render) has no envelope.
const RATE_LIMITED = 'Too many requests. Please wait a moment and try again.';

const isEnvelope = (body: unknown): body is ApiEnvelope<unknown> =>
  typeof body === 'object' && body !== null && Array.isArray((body as ApiEnvelope<unknown>).errors);

export function toApiError(error: unknown): ApiError {
  if (!isAxiosError(error)) return { status: null, message: GENERAL, fieldErrors: {} };
  if (!error.response) return { status: null, message: OFFLINE, fieldErrors: {} };

  const { status, data } = error.response;
  const errors = isEnvelope(data) ? (data.errors ?? []) : [];

  const fieldErrors: Record<string, string> = {};
  for (const { field, message } of errors) {
    if (field && !(field in fieldErrors)) fieldErrors[field] = message;
  }

  const first = errors[0];
  if (status === 429 && !first) {
    return { status, code: 'RATE_LIMITED', message: RATE_LIMITED, fieldErrors };
  }
  return {
    status,
    ...(first?.code && { code: first.code }),
    // A server error's own text is not meant for users.
    message: first && status < 500 ? first.message : GENERAL,
    fieldErrors,
  };
}

// The message alone, for popups (docs/design.md §6).
export const errorMessage = (error: unknown) => toApiError(error).message;
