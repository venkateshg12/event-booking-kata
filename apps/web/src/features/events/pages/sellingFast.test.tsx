import { screen, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { okReply, pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

// X7: the badge on cards and the event page.
const fast = makeEvent({ sellingFast: true, seatsAvailable: 30 });
const calm = makeEvent({ id: 'evt-2', code: 'JAZZ-2027', name: 'Jazz Evening' });

describe('Selling fast', () => {
  it('is shown on the card in place of the seat count, with Book still on', async () => {
    server.use(http.get('/api/events', () => pageReply([fast, calm])));
    renderApp({ route: '/events' });

    const card = within(await screen.findByRole('article', { name: 'Rock Night' }));

    expect(card.getByText('Selling fast')).toBeVisible();
    expect(card.queryByText('30 seats left')).not.toBeInTheDocument();
    expect(card.getByRole('button', { name: /^Book / })).toBeEnabled();
    const other = within(screen.getByRole('article', { name: 'Jazz Evening' }));
    expect(other.queryByText('Selling fast')).not.toBeInTheDocument();
    expect(other.getByText('48 seats left')).toBeVisible();
  });

  it('is shown on the event page', async () => {
    server.use(http.get('/api/events/evt-1', () => okReply(fast)));
    renderApp({ route: '/events/evt-1' });

    await screen.findByRole('heading', { level: 1, name: 'Rock Night' });

    expect(screen.getAllByText('Selling fast').length).toBeGreaterThan(0);
  });
});
