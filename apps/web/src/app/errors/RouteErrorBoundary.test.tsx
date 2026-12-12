import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderApp } from '@/test/renderApp';

import { RouteErrorBoundary } from './RouteErrorBoundary';

function Broken(): never {
  throw new Error('Something broke while drawing');
}

describe('RouteErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a friendly message with Reload and a way back when a page crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // React logs the crash
    renderApp({
      route: '/broken',
      routeTree: [{ path: '/broken', Component: Broken, ErrorBoundary: RouteErrorBoundary }],
    });

    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to events' })).toHaveAttribute('href', '/events');
  });
});
