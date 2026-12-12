// The one shape every API reply has (DECISIONS §5), so both apps agree on it.

// One problem with a request. `field` names the input it belongs to.
export type ApiErrorItem = { message: string; code?: string; field?: string };

export type ApiEnvelope<T, M = undefined> = {
  status: 'success' | 'error';
  data: T;
  meta?: M;
  errors?: ApiErrorItem[];
};

// Sent as `meta` with every paged list.
export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number };

// A paged list as the web app uses it: the items and their page details.
export type Page<T> = { items: T[]; meta: PageMeta };
