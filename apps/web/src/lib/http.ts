import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

// The one Axios instance. /api is forwarded to the API by Vite locally and by
// Vercel in production, so the browser sees one origin: no CORS, no
// withCredentials, and the httpOnly cookies go with every request.
export const http = axios.create({ baseURL: '/api' });

// A 401 from these means "wrong details", so refreshing would not help.
const NO_REFRESH = [
  '/auth/login',
  '/auth/register',
  '/auth/google',
  '/auth/refresh',
  '/auth/password',
  '/auth/verify',
];

// Called once when the session can't be refreshed. The auth feature sets it,
// so this file never imports a feature (docs/frontend/01-architecture.md §6).
// A new handler replaces the old one.
let sessionExpired: () => void = () => {};

export const onSessionExpired = (handler: () => void) => {
  sessionExpired = handler;
};

// One refresh at a time. Every request that gets a 401 meanwhile waits for it.
let refreshing: Promise<unknown> | null = null;

type RetriableRequest = InternalAxiosRequestConfig & { retried?: boolean };

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as RetriableRequest | undefined;
    const skip = NO_REFRESH.some((path) => request?.url?.startsWith(path));

    if (error.response?.status !== 401 || !request || request.retried || skip) {
      return Promise.reject(error);
    }

    request.retried = true;
    try {
      refreshing ??= http
        .post('/auth/refresh')
        .catch((refreshError: unknown) => {
          sessionExpired(); // once, however many requests were waiting
          throw refreshError;
        })
        .finally(() => {
          refreshing = null;
        });
      await refreshing;
    } catch {
      return Promise.reject(error);
    }
    return http(request); // try the original request again, once
  },
);
