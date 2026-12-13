import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

import { SAME_LIST } from '@/utils/navigation/sameList';

import type { AdminView } from '../api/admin.api';

export type AdminTab = 'upcoming' | 'past';

// Upcoming or Past (E18), in the URL as ?tab=past so it survives a reload.
// `when` is taken there by the quick filters. Switching keeps the filters and
// goes back to page 1; each switch is a history entry.
export function useAdminTab() {
  const [params, setParams] = useSearchParams();
  const tab: AdminTab = params.get('tab') === 'past' ? 'past' : 'upcoming';

  // Radix reports one click twice before the URL follows (see useBookingTab).
  const asked = useRef(tab);
  useEffect(() => {
    asked.current = tab;
  }, [tab]);

  const setTab = useCallback(
    (next: AdminTab) => {
      if (next === asked.current) return;
      asked.current = next;
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          if (next === 'past') updated.set('tab', next);
          else updated.delete('tab');
          updated.delete('page');
          return updated;
        },
        { state: SAME_LIST, preventScrollReset: true },
      );
    },
    [setParams],
  );

  const view: AdminView = tab === 'past' ? { when: 'past' } : {};
  return { tab, setTab, view, past: tab === 'past' };
}
