import { screen, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { okReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

// X8: the description on the event page, as plain text.
async function open(description: string | null) {
  server.use(http.get('/api/events/evt-1', () => okReply(makeEvent({ description }))));
  renderApp({ route: '/events/evt-1' });
  await screen.findByRole('heading', { level: 1, name: 'Rock Night' });
}

const about = () => screen.queryByRole('region', { name: 'About this event' });

describe('EventDetailPage: description', () => {
  it('shows it with its line breaks', async () => {
    await open('Doors at 6.\nNo cameras.');

    const text = within(about()!).getByText(/Doors at 6\./);
    expect(text.textContent).toBe('Doors at 6.\nNo cameras.');
    expect(text).toHaveClass('whitespace-pre-line');
  });

  it('shows HTML as text, never as markup', async () => {
    const html = '<img src=x onerror=alert(1)> <b>bold</b>';
    await open(html);

    expect(within(about()!).getByText(html)).toBeVisible();
    expect(about()!.querySelector('img, b')).toBeNull();
  });

  it('has no section without one', async () => {
    await open(null);

    expect(about()).not.toBeInTheDocument();
  });
});
