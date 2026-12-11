// Every response has the same shape, so the frontend always knows where to look.
export type ApiError = { message: string; code?: string; field?: string };

export type ApiEnvelope<T> = {
  status: 'success' | 'error';
  data: T | null;
  meta?: Record<string, unknown>;
  errors?: ApiError[];
};

export const ok = <T>(data: T, meta?: Record<string, unknown>): ApiEnvelope<T> => ({
  status: 'success',
  data,
  meta,
});

export const fail = (...errors: ApiError[]): ApiEnvelope<null> => ({
  status: 'error',
  data: null,
  errors,
});
