import { Toaster as Sonner } from 'sonner';

import { useTheme } from '@/hooks/useTheme';

// Small successes that need no answer (DESIGN §6). Mounted once, in RootLayout.
// Sonner reads toasts out politely and stretches them full width on phones.
export function Toaster() {
  const { theme } = useTheme();
  return <Sonner theme={theme} position="bottom-right" duration={4000} closeButton />;
}
