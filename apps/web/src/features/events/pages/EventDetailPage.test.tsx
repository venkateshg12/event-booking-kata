import { act, screen, waitFor } from '@testing-library/react';
import { delay, http } from 'msw';
import { describe, expect, it } from 'vitest';

import { useAuthStore } from '@/features/auth';
import { failReply, okReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { makeUser } from '@/test/factories/user';
import { fakeEventApi } from '@/test/fakeEventApi';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

const rock = makeEvent(); // 6 March 2027, 6:30 PM, ₹500, 48 seats
const started = makeEvent({ id: 'evt-old', name: 'Old Gig', startsAt: '2026-01-10T13:00:00.000Z' });
const asha = makeUser();

const openEvent = async (
  route = '/events/evt-1',
  options: Parameters<typeof renderApp>[0] = {},
) => {
  const result = renderApp({ route, ...options });
  await screen.findByRole('heading', { level: 1 });
  return result;
};

describe('EventDetailPage: the event', () => {
  it('shows the event to a guest: name, full date, venue, price and seats', async () => {
    fakeEventApi(rock);
    await openEvent();

    expect(screen.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
    expect(screen.getByText('Saturday, 6 March 2027 at 6:30 PM')).toBeVisible();
    expect(screen.getByText('Palace Grounds')).toBeVisible();
    expect(screen.getAllByText('₹500').length).toBeGreaterThan(0);
    expect(screen.getAllByText('48 seats left').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Book Rock Night' })).toBeEnabled();
  });

  it('puts the event name in the document title', async () => {
    fakeEventApi(rock);
    await openEvent();

    await waitFor(() => expect(document.title).toBe('Rock Night · Event Booking'));
  });

  it('shows "Free" for a free event', async () => {
    fakeEventApi(makeEvent({ price: 0 }));
    await openEvent();

    expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
  });

  it('shows "Only 6 left" when few seats remain', async () => {
    fakeEventApi(makeEvent({ seatsAvailable: 6 }));
    await openEvent();

    expect(screen.getAllByText('Only 6 left').length).toBeGreaterThan(0);
  });

  it('shows skeletons while the event loads', async () => {
    fakeEventApi(rock, {
      detail: async () => {
        await delay(100);
        return okReply(rock);
      },
    });
    renderApp({ route: '/events/evt-1' });

    expect(await screen.findByRole('status', { name: 'Loading event' })).toBeInTheDocument();
    await screen.findByRole('heading', { level: 1, name: 'Rock Night' });
    expect(screen.queryByRole('status', { name: 'Loading event' })).not.toBeInTheDocument();
  });

  it('draws at once with the card the list already has, then updates with the server', async () => {
    let answered = false;
    fakeEventApi(rock, {
      detail: async () => {
        await delay(150);
        answered = true;
        return okReply({ ...rock, seatsAvailable: 40 });
      },
    });
    const { user } = await openEvent('/events');
    // (the list's own heading is the page title: wait for the card)
    await user.click(await screen.findByRole('link', { name: 'Rock Night' }));

    await screen.findByText('Saturday, 6 March 2027 at 6:30 PM'); // before the reply
    expect(answered).toBe(false);
    await waitFor(() => expect(screen.getAllByText('40 seats left').length).toBeGreaterThan(0));
  });
});

describe('EventDetailPage: other states', () => {
  it('says "Event not found" for a deleted or wrong link, with a way back to browse', async () => {
    fakeEventApi(rock);
    const { user, url } = renderApp({ route: '/events/deleted-id' });

    expect(await screen.findByText('Event not found')).toBeVisible();
    expect(screen.queryByRole('button', { name: /book/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Browse events' }));

    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('does not ask again for an event that is not there (a 404 is final)', async () => {
    const api = fakeEventApi(rock);
    renderApp({ route: '/events/deleted-id' });

    await screen.findByText('Event not found');
    expect(api.detailGets).toBe(1);
  });

  it('shows "Couldn\'t load this event" for a server error, and Try again loads it', async () => {
    let calls = 0;
    fakeEventApi(rock, {
      detail: () => (++calls === 1 ? failReply(500, { message: 'boom' }) : okReply(rock)),
    });
    const { user } = renderApp({ route: '/events/evt-1' });

    expect(await screen.findByText("Couldn't load this event")).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  });

  // The Book button stays where it was, turned off, and says why; the
  // reason is not repeated beside it.
  it('turns Book off and shows "Started" on it once the event has started', async () => {
    fakeEventApi(started);
    await openEvent('/events/evt-old', { signedIn: asha });

    expect(screen.getByRole('heading', { level: 1, name: 'Old Gig' })).toBeVisible();
    const button = screen.getByRole('button', { name: 'Book Old Gig, Started' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(/^Started$/);
    expect(screen.getAllByText('Started')).toHaveLength(1);
  });

  it('turns Book off and shows "Sold out" on it when no seats are left', async () => {
    fakeEventApi(makeEvent({ seatsAvailable: 0 }));
    await openEvent();

    const button = screen.getByRole('button', { name: 'Book Rock Night, Sold out' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(/^Sold out$/);
    expect(screen.getAllByText('Sold out')).toHaveLength(1);
  });
});

describe('EventDetailPage: going back to the list', () => {
  it('goes to the list when the page was opened directly', async () => {
    fakeEventApi(rock);
    const { user, url } = await openEvent();

    await user.click(screen.getByRole('link', { name: 'All events' }));

    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('returns to the list with the same filters when the user came from it', async () => {
    fakeEventApi(rock);
    const { user, url } = renderApp({ route: '/events?category=concert&page=1' });

    await user.click(await screen.findByRole('link', { name: 'Rock Night' }));
    await screen.findByRole('heading', { level: 1, name: 'Rock Night' });
    await user.click(screen.getByRole('link', { name: 'All events' }));

    await waitFor(() => expect(url()).toBe('/events?category=concert&page=1'));
  });
});

describe('EventDetailPage: Book', () => {
  it('sends a guest to log in and then back to this event with the booking opening', async () => {
    fakeEventApi(rock);
    const { user, url } = await openEvent();

    await user.click(screen.getByRole('button', { name: 'Book Rock Night' }));

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fevents%2Fevt-1%3Fbook%3D1'));
  });

  it('turns Book off while the session is still loading', async () => {
    fakeEventApi(rock);
    await openEvent('/events/evt-1', { sessionLoading: true });

    expect(screen.getByRole('button', { name: 'Book Rock Night' })).toBeDisabled();
  });

  it('logging in from the Book button brings the guest back to a ready booking dialog', async () => {
    fakeEventApi(rock);
    server.use(http.post('/api/auth/login', () => okReply(asha)));
    const { user, url } = renderApp({
      route: '/login?redirect=%2Fevents%2Fevt-1%3Fbook%3D1',
    });

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('dialog', { name: 'Rock Night' })).toBeVisible();
    await waitFor(() => expect(url()).toBe('/events/evt-1'));
  });
});

describe('EventDetailPage: ?book=1', () => {
  it('opens the booking dialog for a user, then removes ?book=1 from the URL', async () => {
    fakeEventApi(rock);
    const { url, router } = renderApp({ route: '/events/evt-1?book=1', signedIn: asha });

    expect(await screen.findByRole('dialog', { name: 'Rock Night' })).toBeVisible();
    await waitFor(() => expect(url()).toBe('/events/evt-1'));
    expect(router.state.historyAction).toBe('REPLACE'); // Back doesn't reopen it
    // still open after the URL changed
    expect(screen.getByRole('dialog', { name: 'Rock Night' })).toBeVisible();
  });

  it('opens it only once: after the user closes it, it stays closed', async () => {
    fakeEventApi(rock);
    const { user, url } = renderApp({ route: '/events/evt-1?book=1', signedIn: asha });
    await screen.findByRole('dialog', { name: 'Rock Night' });
    await waitFor(() => expect(url()).toBe('/events/evt-1'));

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('link', { name: 'All events' })); // some other render
    await waitFor(() => expect(url()).toBe('/events'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does nothing for a guest: no dialog', async () => {
    fakeEventApi(rock);
    await openEvent('/events/evt-1?book=1');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Book Rock Night' })).toBeEnabled();
  });

  it('waits for the session: opens once the user turns out to be logged in', async () => {
    fakeEventApi(rock);
    renderApp({ route: '/events/evt-1?book=1', sessionLoading: true });
    await screen.findByRole('heading', { level: 1, name: 'Rock Night' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    act(() => useAuthStore.setState({ user: asha, status: 'ready' }));

    expect(await screen.findByRole('dialog', { name: 'Rock Night' })).toBeVisible();
  });

  it.each([
    ['has started', started, '/events/evt-old?book=1'],
    ['is sold out', makeEvent({ seatsAvailable: 0 }), '/events/evt-1?book=1'],
  ])('does nothing for an event that %s', async (_case, event, route) => {
    fakeEventApi(event);
    await openEvent(route, { signedIn: asha });

    // The event page itself is there (not a 404), and nothing opened.
    expect(screen.getByRole('heading', { level: 1, name: event.name })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
