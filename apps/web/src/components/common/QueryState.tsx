import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { toApiError } from '@/lib/apiError';

import { ErrorState } from './ErrorState';

type Props<T> = {
  // A query, or several combined into one.
  query: Pick<UseQueryResult<T>, 'data' | 'isPending' | 'isError' | 'error'> & {
    refetch: () => unknown;
  };
  isEmpty: (data: T) => boolean;
  loading: ReactNode; // skeletons the shape of the content
  empty: ReactNode;
  errorTitle: string;
  children: (data: T) => ReactNode;
};

// Every data screen has four states (pages-and-components §2): loading, empty, error, data.
// One place picks the right one, so no page forgets any.
export function QueryState<T>({ query, isEmpty, loading, empty, errorTitle, children }: Props<T>) {
  if (query.isPending) return loading;
  if (query.isError || query.data === undefined) {
    return (
      <ErrorState
        title={errorTitle}
        message={toApiError(query.error).message}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return isEmpty(query.data) ? empty : children(query.data);
}
