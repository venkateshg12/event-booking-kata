import { Toaster as Sonner } from 'sonner';

// Small successes that need no answer (DESIGN §6). Mounted once, in RootLayout.
// Sonner reads toasts out politely and stretches them full width on phones.
export function Toaster() {
  return <Sonner position="bottom-right" duration={4000} closeButton />;
}
