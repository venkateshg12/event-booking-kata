import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { App } from './App';

// The whole app as main.tsx renders it, in the browser router at "/".
describe('App', () => {
  it('shows the app name in the page header', async () => {
    render(<App />);

    expect(await screen.findByRole('banner')).toHaveTextContent('Event Booking');
  });

  it('has one main area for the page content', async () => {
    render(<App />);

    expect(await screen.findByRole('main')).toBeInTheDocument();
  });
});
