import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

// Typing a year by keyboard, a date box holds 0002, then 0020, 0202 and only
// then 2027. jsdom has no such typing, so each step is set as the browser would.
const HALF_TYPED = '0002-04-01';

const openEvents = async (route = '/events') => {
  const handle = () => pageReply([makeEvent()]);
  server.use(http.get('/api/events', handle), http.get('/api/events/search', handle));
  const app = renderApp({ route });
  await screen.findByRole('article', { name: 'Rock Night' });
  return app;
};
const box = (label: string) => screen.getByLabelText(label);
const put = (label: string, value: string) => fireEvent.change(box(label), { target: { value } });

describe('EventsPage: typing a date', () => {
  it.each(['From', 'To'])('%s is applied only when the year is complete', async (label) => {
    const { url, router } = await openEvents();

    for (const value of [HALF_TYPED, '0020-04-01', '0202-04-01']) {
      put(label, value);
      expect(box(label)).toHaveValue(value); // the box keeps what is being typed
      expect(url()).toBe('/events');
    }
    put(label, '2027-04-01');

    await waitFor(() => expect(url()).toBe(`/events?${label.toLowerCase()}=2027-04-01`));
    // One history entry for the whole date.
    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events'));
  });

  it.each([
    ['Today', 'today', 'From'],
    ['Today', 'today', 'To'],
    ['This weekend', 'weekend', 'From'],
    ['This weekend', 'weekend', 'To'],
  ])(
    'a half-typed date leaves %s (when=%s) on; a whole %s date replaces it',
    async (chip, when, label) => {
      const { url } = await openEvents(`/events?when=${when}`);
      const pressed = () =>
        within(screen.getByRole('group', { name: 'Quick filters' })).getByRole('button', {
          name: chip,
        });

      for (const value of [HALF_TYPED, '0020-04-01', '0202-04-01']) put(label, value);
      expect(url()).toBe(`/events?when=${when}`);
      expect(pressed()).toHaveAttribute('aria-pressed', 'true');

      put(label, '2027-04-01');
      await waitFor(() => expect(url()).toBe(`/events?${label.toLowerCase()}=2027-04-01`));
    },
  );

  it('leaving the box with a half-typed year puts back the date in use', async () => {
    const { url } = await openEvents('/events?from=2027-04-01');

    put('From', HALF_TYPED);
    fireEvent.blur(box('From'));

    expect(box('From')).toHaveValue('2027-04-01');
    expect(url()).toBe('/events?from=2027-04-01');
  });

  it('emptying the box removes the filter', async () => {
    const { url } = await openEvents('/events?from=2027-04-01');

    put('From', '');

    await waitFor(() => expect(url()).toBe('/events'));
  });

  it('Clear filters empties a half-typed date', async () => {
    const { user, url } = await openEvents('/events?category=concert');

    put('From', HALF_TYPED);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(url()).toBe('/events'));
    expect(box('From')).toHaveValue('');
  });

  it('the Back button empties a half-typed date', async () => {
    const { user, url, router } = await openEvents();
    await user.click(screen.getByRole('button', { name: 'Concert' }));

    put('From', HALF_TYPED);
    await router.navigate(-1);

    await waitFor(() => expect(url()).toBe('/events'));
    // The page redraws just after the URL changes.
    await waitFor(() => expect(box('From')).toHaveValue(''));
  });
});

// Retyping a month as 12 applies January, then December. One stay in a date box
// of typing is one history entry, so one Back press undoes it. Each date picked
// from the calendar is a step of its own.
describe('EventsPage: editing a date and the history', () => {
  const APRIL = '/events?from=2027-04-01';

  // A typed change arrives while its key is held down. A date picked from the
  // calendar arrives with no key at all (checked in Chromium).
  const key = (value: string, change: () => void) => {
    fireEvent.keyDown(box('From'), { key: value });
    change();
    fireEvent.keyUp(box('From'), { key: value });
  };
  const type = (date: string, pressed = '1') => key(pressed, () => put('From', date));
  const applied = (url: () => string, date: string) =>
    waitFor(() => expect(url()).toBe(`/events?from=${date}`));
  // Changes the box one way or the other, and waits for the URL to follow.
  const enter = async (url: () => string, date: string) => {
    type(date);
    await applied(url, date);
  };
  const pick = async (url: () => string, date: string) => {
    put('From', date);
    await applied(url, date);
  };
  const back = async (router: ReturnType<typeof renderApp>['router'], url: () => string) => {
    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe(APRIL));
    await waitFor(() => expect(box('From')).toHaveValue('2027-04-01'));
  };

  it('later edits without leaving the box replace the first one', async () => {
    const { url, router } = await openEvents(APRIL);

    await enter(url, '2027-01-01');
    await enter(url, '2027-12-01');

    await back(router, url);
  });

  it('after leaving the box, the next edit adds its own entry', async () => {
    const { url, router } = await openEvents(APRIL);

    await enter(url, '2027-05-01');
    fireEvent.blur(box('From'));
    await enter(url, '2027-06-01');

    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events?from=2027-05-01'));
  });

  it('after Back, still in the box, the next date adds an entry', async () => {
    const { url, router } = await openEvents(APRIL);

    await enter(url, '2027-05-01');
    await back(router, url);
    await enter(url, '2027-06-01');

    // Replacing here would lose April.
    await back(router, url);
  });

  it('erasing a half-typed date first does not replace an older entry', async () => {
    const { user, url, router } = await openEvents();
    await user.click(screen.getByRole('button', { name: 'Concert' }));

    type(HALF_TYPED);
    type('', 'Backspace'); // nothing was applied, so there is nothing to replace
    type('2027-04-01');
    await waitFor(() => expect(url()).toBe('/events?category=concert&from=2027-04-01'));

    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events?category=concert'));
  });

  it.each([
    ['two dates picked in one visit', pick, pick],
    ['a date picked after a typed one', enter, pick],
    ['a date typed after a picked one', pick, enter],
  ])('%s are two steps', async (_case, first, second) => {
    const { url, router } = await openEvents(APRIL);

    await first(url, '2027-05-01');
    await second(url, '2027-06-01');

    await router.navigate(-1);
    await applied(url, '2027-05-01');
  });

  // Keys that change nothing, or open the calendar, must not make the next pick
  // look typed. The calendar takes focus, so a key that opens it is never
  // released in the box.
  it.each([
    ['a digit that changed nothing', () => key('0', () => {})],
    ['Enter on the calendar button', () => fireEvent.keyDown(box('From'), { key: 'Enter' })],
    [
      'Alt+Down, which opens the calendar',
      () => fireEvent.keyDown(box('From'), { key: 'ArrowDown', altKey: true }),
    ],
  ])('a pick after %s is still its own step', async (_case, press) => {
    const { url, router } = await openEvents(APRIL);

    await enter(url, '2027-05-01');
    press();
    await pick(url, '2027-06-01');

    await router.navigate(-1);
    await applied(url, '2027-05-01');
  });
});
