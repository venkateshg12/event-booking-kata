import { useState } from 'react';

import type { PopupContent } from '@/components/common/AlertPopup';

// One popup per page: call show(...) to open it, and spread `popup` onto <AlertPopup />.
export function usePopup() {
  const [content, setContent] = useState<PopupContent | null>(null);

  return {
    show: setContent,
    popup: { content, onClose: () => setContent(null) },
  };
}
