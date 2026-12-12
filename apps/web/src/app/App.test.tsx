import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { App } from './App';

describe('App', () => {
  it('shows the app name in the page header', () => {
    render(<App />);

    expect(screen.getByRole('banner')).toHaveTextContent('Event Booking');
  });

  it('has one main area for the page content', () => {
    render(<App />);

    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
