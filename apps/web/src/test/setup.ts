import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

import { useAuthStore } from '@/features/auth';
import { queryClient } from '@/lib/queryClient';

import { server, unplanned } from './server';

// The first test of a file waits for a lazy page to be compiled; with all the
// packages testing at once that can pass the 1 s findBy waits by default.
configure({ asyncUtilTimeout: 4000 });

// jsdom has no layout engine. Radix menus and dialogs call these, so give
// them harmless stand-ins.
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoResizeObserver;
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
// jsdom defines scrollTo but only logs "Not implemented" (React Router's
// <ScrollRestoration /> calls it on every navigation), so replace it outright.
window.scrollTo = () => {};
// Sonner (toasts) asks for the colour scheme.
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

// A request a test didn't plan for gets an error reply (MSW 3 calls the option
// onUnhandledFrame). A page can absorb that and the test still pass, leaving
// only a line on stderr, so the test is failed as well (afterEach).
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));

// Tests should fail fast, not wait for retries.
const defaults = queryClient.getDefaultOptions();
queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } });

afterEach(() => {
  cleanup();
  toast.dismiss(); // sonner keeps toasts in a module-level store
  server.resetHandlers();
  // Every test starts as if the app had just opened.
  useAuthStore.setState(useAuthStore.getInitialState());
  queryClient.clear();
  // Last, so a failure here still leaves a clean start for the next test.
  expect(unplanned.splice(0), 'requests with no fake reply').toEqual([]);
});

afterAll(() => server.close());
