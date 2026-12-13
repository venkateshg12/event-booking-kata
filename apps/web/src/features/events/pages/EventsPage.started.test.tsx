import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeEvent } from '@/test/factories/event';
import { makeUser } from '@/test/factories/user';
import { fakeEventApi } from '@/test/fakeEventApi';
import { renderApp } from '@/test/renderApp';

// Audit problem 21: an event that starts while its page is open turns from
// "Book" to "Started" at that moment, without a reload. It used to change
// only when the data loaded again.
const STARTS = '2027-03-06T13:00:00.000Z';
const rock = makeEvent({ startsAt: STARTS });
const asha = makeUser();

const seconds = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 1000));

beforeEach(() => {
  // The clock is ours, and still ticks so that requests and waits work.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2027-03-06T12:59:30.000Z')); // 30 s before it starts
});
afterEach(() => {
  vi.useRealTimers();
});

describe('an event that starts while the page is open', () => {
  it('turns its card on the events page to Started, with no new request', async () => {
    const api = fakeEventApi(rock);
    renderApp({ route: '/events' });
    expect(await screen.findByRole('button', { name: 'Book Rock Night' })).toBeEnabled();
    const lists = api.listGets;

    await seconds(31);

    const started = await screen.findByRole('button', { name: 'Book Rock Night, Started' });
    expect(started).toBeDisabled();
    expect(api.listGets).toBe(lists);
  });

  it('turns the event page to Started', async () => {
    fakeEventApi(rock);
    renderApp({ route: '/events/evt-1' });
    expect(await screen.findByRole('button', { name: 'Book Rock Night' })).toBeEnabled();

    await seconds(31);

    expect(await screen.findByRole('button', { name: 'Book Rock Night, Started' })).toBeDisabled();
  });

  it('tells someone with the booking dialog open that it has started', async () => {
    fakeEventApi(rock);
    const { user } = renderApp({ route: '/events/evt-1', signedIn: asha });
    await user.click(await screen.findByRole('button', { name: 'Book Rock Night' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Rock Night' }));

    await seconds(31);

    expect(await dialog.findByText('This event has started')).toBeVisible();
  });
});
