import type { PageMeta, PublicEvent, PublicUser } from '@event-booking/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, http } from 'msw';
import type { RouteObject } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/app/router/routes';
import { failReply, okReply, pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { makeUser } from '@/test/factories/user';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

type Sent = { path: string; params: Record<string, string>; at: number };

const rock = makeEvent();
const marathon = makeEvent({
  id: 'evt-2',
  code: 'RUN-2027',
  name: 'City Marathon',
  venue: 'Cubbon Park',
  category: 'sports',
  price: 0,
  seatsAvailable: 6,
});
const hamlet = makeEvent({
  id: 'evt-3',
  code: 'HAMLET-2027',
  name: 'Hamlet',
  venue: 'Ranga Shankara',
  category: 'theatre',
  price: 75000,
  seatsAvailable: 0,
});

// Answers both list endpoints and records what was asked, and when.
function replyWith(
  reply: (sent: Sent) => Response | Promise<Response> = () => pageReply([rock, marathon, hamlet]),
) {
  const sent: Sent[] = [];
  const handle = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const entry = {
      path: url.pathname,
      params: Object.fromEntries(url.searchParams),
      at: performance.now(),
    };
    sent.push(entry);
    return reply(entry);
  };
  server.use(http.get('/api/events', handle), http.get('/api/events/search', handle));
  return sent;
}

const paged = (meta: Partial<PageMeta>, items: PublicEvent[] = [rock, marathon, hamlet]) =>
  pageReply(items, { total: 36, totalPages: 3, ...meta });

const card = (name: string) => screen.getByRole('article', { name });
// Longer than the 300 ms a typed field waits before it writes to the URL.
const afterTypingWait = () => new Promise((resolve) => setTimeout(resolve, 400));
const openEvents = async (route = '/events') => {
  const result = renderApp({ route });
  await screen.findByRole('heading', { level: 1, name: 'Upcoming events' });
  return result;
};

describe('EventsPage: filters and page live in the URL', () => {
  it('asks GET /api/events for page 1 when no filter is set', async () => {
    const sent = replyWith();
    await openEvents();

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({ path: '/api/events', params: { page: '1' } });
  });

  it('a shared link shows the same results: every filter and the page come from the URL', async () => {
    const sent = replyWith(() => paged({ page: 2 }));
    await openEvents(
      '/events?name=rock&venue=palace&category=concert&from=2027-03-01&to=2027-03-08&minPrice=500&maxPrice=1000&page=2',
    );

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({
      path: '/api/events/search',
      params: {
        name: 'rock',
        venue: 'palace',
        category: 'concert',
        from: '2027-02-28T18:30:00.000Z',
        to: '2027-03-08T18:29:59.999Z',
        minPrice: '50000',
        maxPrice: '100000',
        page: '2',
      },
    });
    expect(screen.getByLabelText('Search by name')).toHaveValue('rock');
    expect(screen.getByLabelText('Venue')).toHaveValue('palace');
    expect(screen.getByRole('button', { name: 'Concert' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('From')).toHaveValue('2027-03-01');
    expect(screen.getByLabelText('To')).toHaveValue('2027-03-08');
    expect(screen.getByLabelText('Min price')).toHaveValue(500);
    expect(screen.getByLabelText('Max price')).toHaveValue(1000);
    expect(screen.getByText('Page 2 of 3')).toBeVisible();
  });

  it('ignores values in the URL that make no sense', async () => {
    const sent = replyWith();
    await openEvents('/events?page=abc&category=opera&minPrice=-5&from=not-a-day');

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({ path: '/api/events', params: { page: '1' } });
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores a shared link price that is below zero or over what the API takes', async () => {
    const sent = replyWith();
    await openEvents('/events?minPrice=-5&maxPrice=99999999');

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({ path: '/api/events', params: { page: '1' } });
    expect(screen.getByLabelText('Min price')).toHaveValue(null);
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
  });

  it('waits 300 ms after typing stops, then searches once with the whole text', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents();
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    const typedAt = performance.now();
    const searches = () => sent.filter((request) => request.path === '/api/events/search');
    expect(searches()).toHaveLength(0);

    await waitFor(() => expect(searches()).toHaveLength(1));
    expect(searches()[0]!.params).toEqual({ name: 'rock', page: '1' });
    expect(searches()[0]!.at - typedAt).toBeGreaterThanOrEqual(250);
    expect(url()).toBe('/events?name=rock');
  });

  it('typing replaces the history entry, but a category chip adds one that Back undoes', async () => {
    replyWith();
    const { user, url, router } = await openEvents();

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    await waitFor(() => expect(url()).toBe('/events?name=rock'));
    expect(router.state.historyAction).toBe('REPLACE');

    await user.click(screen.getByRole('button', { name: 'Concert' }));
    expect(url()).toBe('/events?name=rock&category=concert');
    expect(router.state.historyAction).toBe('PUSH');

    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events?name=rock'));
  });

  it.each([
    [
      'choosing a category',
      async (user: ReturnType<typeof renderApp>['user']) =>
        user.click(screen.getByRole('button', { name: 'Concert' })),
      '/events?category=concert',
      { category: 'concert', page: '1' },
    ],
    [
      'typing a name',
      async (user: ReturnType<typeof renderApp>['user']) =>
        user.type(screen.getByLabelText('Search by name'), 'rock'),
      '/events?name=rock',
      { name: 'rock', page: '1' },
    ],
  ])('goes back to page 1 after %s', async (_case, change, expected, asked) => {
    const sent = replyWith(() => paged({ page: 3 }));
    const { user, url } = await openEvents('/events?page=3');
    await screen.findByRole('article', { name: 'Rock Night' });

    await change(user);

    await waitFor(() => expect(url()).toBe(expected));
    // Not "the last request": page 2 is fetched ahead of time right after.
    await waitFor(() => expect(sent).toContainEqual(expect.objectContaining({ params: asked })));
  });

  it('takes prices in rupees and sends them in paise', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents();
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Min price'), '500');
    await user.type(screen.getByLabelText('Max price'), '1000');

    await waitFor(() =>
      expect(sent.at(-1)).toMatchObject({
        path: '/api/events/search',
        params: { minPrice: '50000', maxPrice: '100000', page: '1' },
      }),
    );
    expect(url()).toBe('/events?minPrice=500&maxPrice=1000');
  });

  it('sends a date range as the start and end of those local days', async () => {
    const sent = replyWith();
    await openEvents();
    await screen.findByRole('article', { name: 'Rock Night' });

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2027-03-08' } });

    await waitFor(() =>
      expect(sent.at(-1)!.params).toEqual({
        from: '2027-02-28T18:30:00.000Z',
        to: '2027-03-08T18:29:59.999Z',
        page: '1',
      }),
    );
  });
});

describe('EventsPage: quick filters', () => {
  // Wednesday 3 March 2027, at noon.
  beforeEach(() => {
    vi.setSystemTime(new Date(2027, 2, 3, 12, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const today = { from: '2027-03-02T18:30:00.000Z', to: '2027-03-03T18:29:59.999Z' };
  const weekend = { from: '2027-03-05T18:30:00.000Z', to: '2027-03-07T18:29:59.999Z' };

  const chip = (name: string) =>
    within(screen.getByRole('group', { name: 'Quick filters' })).getByRole('button', { name });
  const expectPressed = (name: string, pressed: boolean) =>
    expect(chip(name)).toHaveAttribute('aria-pressed', String(pressed));

  it('offers Free, Today and This weekend, none of them pressed', async () => {
    replyWith();
    await openEvents();

    for (const name of ['Free', 'Today', 'This weekend']) expectPressed(name, false);
  });

  it.each([
    ['Free', '/events?free=1', { maxPrice: '0' }],
    ['Today', '/events?when=today', today],
    ['This weekend', '/events?when=weekend', weekend],
  ])('%s filters when pressed, and stops when pressed again', async (name, expected, asked) => {
    const sent = replyWith();
    const { user, url } = await openEvents();

    await user.click(chip(name));

    expect(url()).toBe(expected);
    expectPressed(name, true);
    await waitFor(() =>
      expect(sent.at(-1)).toMatchObject({
        path: '/api/events/search',
        params: { ...asked, page: '1' },
      }),
    );

    await user.click(chip(name));

    expect(url()).toBe('/events');
    expectPressed(name, false);
  });

  it('Today and This weekend replace each other', async () => {
    replyWith();
    const { user, url } = await openEvents();

    await user.click(chip('Today'));
    await user.click(chip('This weekend'));

    expect(url()).toBe('/events?when=weekend');
    expectPressed('Today', false);
    expectPressed('This weekend', true);
  });

  it('Free stays on beside Today', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents();

    await user.click(chip('Free'));
    await user.click(chip('Today'));

    expect(url()).toBe('/events?free=1&when=today');
    expectPressed('Free', true);
    expectPressed('Today', true);
    await waitFor(() =>
      expect(sent.at(-1)!.params).toEqual({ ...today, maxPrice: '0', page: '1' }),
    );
  });

  it('a chip goes back to page 1, and adds a history entry that Back undoes', async () => {
    replyWith(() => paged({ page: 3 }));
    const { user, url, router } = await openEvents('/events?page=3');

    await user.click(chip('Free'));

    expect(url()).toBe('/events?free=1');
    expect(router.state.historyAction).toBe('PUSH');
    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events?page=3'));
  });

  it('turning Free on clears the typed prices', async () => {
    replyWith();
    const { user, url } = await openEvents('/events?minPrice=500&maxPrice=1000');

    await user.click(chip('Free'));

    expect(url()).toBe('/events?free=1');
    expect(screen.getByLabelText('Min price')).toHaveValue(null);
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
  });

  it.each([
    ['Today', '/events?when=today'],
    ['This weekend', '/events?when=weekend'],
  ])('turning %s on clears the chosen dates', async (name, expected) => {
    replyWith();
    const { user, url } = await openEvents('/events?from=2027-04-01&to=2027-04-02');

    await user.click(chip(name));

    expect(url()).toBe(expected);
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');
  });

  it.each(['Min price', 'Max price'])('typing a %s turns Free off, not Today', async (label) => {
    replyWith();
    const { user, url } = await openEvents('/events?free=1&when=today');

    await user.type(screen.getByLabelText(label), '500');

    const key = label === 'Min price' ? 'minPrice' : 'maxPrice';
    await waitFor(() => expect(url()).toBe(`/events?when=today&${key}=500`));
    // The page redraws just after the URL changes.
    await waitFor(() => expectPressed('Free', false));
    expectPressed('Today', true);
  });

  it.each(['From', 'To'])(
    'choosing a "%s" date turns the day chip off, not Free',
    async (label) => {
      replyWith();
      const { url } = await openEvents('/events?free=1&when=weekend');

      fireEvent.change(screen.getByLabelText(label), { target: { value: '2027-04-01' } });

      await waitFor(() => expect(url()).toBe(`/events?free=1&${label.toLowerCase()}=2027-04-01`));
      await waitFor(() => expectPressed('This weekend', false));
      expectPressed('Free', true);
    },
  );

  it.each(['Min price', 'Max price'])(
    'pressing Free right after typing a %s drops what was typed',
    async (label) => {
      const sent = replyWith();
      const { user, url } = await openEvents();

      await user.type(screen.getByLabelText(label), '500');
      await user.click(chip('Free')); // before the typed price reaches the URL
      await afterTypingWait();

      expect(url()).toBe('/events?free=1');
      expectPressed('Free', true);
      expect(screen.getByLabelText(label)).toHaveValue(null);
      expect(sent.at(-1)!.params).toEqual({ maxPrice: '0', page: '1' });
    },
  );

  it('turning Free off right after typing a price drops it too', async () => {
    replyWith();
    const { user, url } = await openEvents('/events?free=1');

    await user.type(screen.getByLabelText('Max price'), '500');
    await user.click(chip('Free'));
    await afterTypingWait();

    expect(url()).toBe('/events');
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
  });

  it('pressing Free keeps a name that is still being typed', async () => {
    replyWith();
    const { user, url } = await openEvents();

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    await user.click(chip('Free'));

    await waitFor(() => expect(url()).toBe('/events?free=1&name=rock'));
  });

  // The API takes 0 to 2,147,483,647 paise: anything else filters nothing, so
  // it must not take Free away either.
  it.each([
    ['Min price', '-5'],
    ['Max price', '-5'],
    ['Min price', '99999999'],
    ['Max price', '21474837'], // one rupee over the most the API takes
  ])('an unusable %s (%s) leaves Free on and changes nothing', async (label, text) => {
    const sent = replyWith();
    const { user, url } = await openEvents('/events?free=1');
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.type(screen.getByLabelText(label), text);
    await afterTypingWait();

    expect(url()).toBe('/events?free=1');
    expectPressed('Free', true);
    expect(sent).toHaveLength(1); // nothing new was asked
    // The box shows what is filtering, which is nothing.
    expect(screen.getByLabelText(label)).toHaveValue(null);
  });

  it.each(['0', '21474836'])('a price of %s is usable, so it turns Free off', async (text) => {
    replyWith();
    const { user, url } = await openEvents('/events?free=1');

    await user.type(screen.getByLabelText('Max price'), text);

    await waitFor(() => expect(url()).toBe(`/events?maxPrice=${text}`));
  });

  it('a shared link presses the chips and shows the same results', async () => {
    const sent = replyWith();
    await openEvents('/events?free=1&when=weekend');

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({
      path: '/api/events/search',
      params: { ...weekend, maxPrice: '0', page: '1' },
    });
    expectPressed('Free', true);
    expectPressed('This weekend', true);
  });

  it('in a hand-made link the chips win over typed prices and dates', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents(
      '/events?free=1&minPrice=500&maxPrice=1000&when=today&from=2027-04-01&to=2027-04-02',
    );

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]!.params).toEqual({ ...today, maxPrice: '0', page: '1' });
    expect(screen.getByLabelText('Min price')).toHaveValue(null);
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.getByLabelText('To')).toHaveValue('');

    // The hidden values must not come back when the chips are turned off.
    await user.click(chip('Free'));
    await user.click(chip('Today'));
    expect(url()).toBe('/events');
  });

  it('ignores chip values in the URL that make no sense', async () => {
    const sent = replyWith();
    await openEvents('/events?free=yes&when=tomorrow');

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(sent[0]).toMatchObject({ path: '/api/events', params: { page: '1' } });
    expectPressed('Free', false);
    expectPressed('Today', false);
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('Clear filters turns the chips off', async () => {
    replyWith();
    const { user, url } = await openEvents('/events?free=1&when=today');
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(url()).toBe('/events');
    expectPressed('Free', false);
    expectPressed('Today', false);
  });
});

// A price the API can't take filters nothing, so typing one over a working
// price must not take that price away. The box is set in one step, as a paste is.
describe('EventsPage: an unusable price with Free off', () => {
  const put = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it.each([
    ['Min price', 'minPrice', '-5'],
    ['Max price', 'maxPrice', '-5'],
    ['Min price', 'minPrice', '21474837'],
    ['Max price', 'maxPrice', '99999999'],
  ])('%s: the working price stays when %s=%s is typed over it', async (label, key, text) => {
    const sent = replyWith();
    const { url, router } = await openEvents(`/events?${key}=500`);
    await screen.findByRole('article', { name: 'Rock Night' });

    put(label, text);
    await afterTypingWait();

    expect(url()).toBe(`/events?${key}=500`);
    expect(router.state.historyAction).toBe('POP'); // no new history entry
    expect(sent).toHaveLength(1); // nothing new was asked
    expect(screen.getByLabelText(label)).toHaveValue(500); // what is filtering
  });

  it('with no price set, it changes nothing and the box empties', async () => {
    const sent = replyWith();
    const { url, router } = await openEvents();
    await screen.findByRole('article', { name: 'Rock Night' });

    put('Max price', '-5');
    await afterTypingWait();

    expect(url()).toBe('/events');
    expect(router.state.historyAction).toBe('POP');
    expect(sent).toHaveLength(1);
    expect(screen.getByLabelText('Max price')).toHaveValue(null);
  });

  it('does not send a later page back to page 1', async () => {
    replyWith(() => paged({ page: 2 }));
    const { url } = await openEvents('/events?maxPrice=500&page=2');
    await screen.findByRole('article', { name: 'Rock Night' });

    put('Max price', '-5');
    await afterTypingWait();

    expect(url()).toBe('/events?maxPrice=500&page=2');
  });

  it('emptying the box still removes the price', async () => {
    replyWith();
    const { url } = await openEvents('/events?maxPrice=500');

    put('Max price', '');

    await waitFor(() => expect(url()).toBe('/events'));
  });
});

// The search takes 100 characters. A longer name or venue was dropped, and the
// box emptied.
describe('EventsPage: a name or venue longer than the search takes', () => {
  const kept = 'a'.repeat(100);

  it.each([
    ['Search by name', 'name'],
    ['Venue', 'venue'],
  ])('%s: a longer paste is cut to 100 characters and searched', async (label, key) => {
    const sent = replyWith();
    const { user, url } = await openEvents();
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.click(screen.getByLabelText(label));
    await user.paste(`${kept}b`);
    await afterTypingWait();

    expect(screen.getByLabelText(label)).toHaveValue(kept);
    expect(url()).toBe(`/events?${key}=${kept}`);
    await waitFor(() => expect(sent.at(-1)!.params).toMatchObject({ [key]: kept }));
  });

  it('typing past 100 characters keeps the text and its results', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents(`/events?name=${kept}`);
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.type(screen.getByLabelText('Search by name'), 'b');
    await afterTypingWait();

    expect(screen.getByLabelText('Search by name')).toHaveValue(kept);
    expect(url()).toBe(`/events?name=${kept}`);
    expect(sent).toHaveLength(1); // nothing new was asked
  });
});

describe('EventsPage: Clear filters', () => {
  it('is not shown when no filter is set', async () => {
    replyWith();
    await openEvents();

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('is shown when a filter is set, and removes every filter and the page', async () => {
    const sent = replyWith();
    const { user, url } = await openEvents('/events?name=rock&category=concert&page=2');
    await screen.findByRole('article', { name: 'Rock Night' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(url()).toBe('/events');
    expect(screen.getByLabelText('Search by name')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    // Not "the last request": opening page 2 of one page redirects to page 1,
    // and that request can reach the server after this one.
    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({ path: '/api/events', params: { page: '1' } }),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });
});

// A typed field waits 300 ms. Anything that undoes or removes filters in that
// time must also drop the text that has not reached the URL yet.
describe('EventsPage: text still being typed', () => {
  const boxes = [
    ['Search by name', 'rock', ''],
    ['Venue', 'palace', ''],
    ['Min price', '500', null],
    ['Max price', '500', null],
  ] as const;

  it.each(boxes)('Clear filters drops it (%s)', async (label, text, empty) => {
    replyWith();
    const { user, url } = await openEvents('/events?category=concert');

    await user.type(screen.getByLabelText(label), text);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await afterTypingWait();

    expect(url()).toBe('/events');
    expect(screen.getByLabelText(label)).toHaveValue(empty);
  });

  it.each(boxes)('the Back button drops it (%s)', async (label, text, empty) => {
    replyWith();
    const { user, url, router } = await openEvents();
    await user.click(screen.getByRole('button', { name: 'Concert' }));

    await user.type(screen.getByLabelText(label), text);
    await router.navigate(-1);
    await afterTypingWait();

    expect(url()).toBe('/events');
    expect(screen.getByLabelText(label)).toHaveValue(empty);
  });

  it('a category chip keeps it, because it only adds a filter', async () => {
    replyWith();
    const { user, url } = await openEvents();

    await user.type(screen.getByLabelText('Max price'), '500');
    await user.click(screen.getByRole('button', { name: 'Concert' }));

    await waitFor(() => expect(url()).toBe('/events?category=concert&maxPrice=500'));
  });
});

// Leaving for another place within that time must not be undone, or changed,
// by the text that was still waiting.
describe('EventsPage: going somewhere else while still typing', () => {
  type App = ReturnType<typeof renderApp>;
  type Way = {
    way: string;
    from: string;
    as?: PublicUser;
    go: (app: App) => Promise<unknown>;
    to: string;
  };

  const member = makeUser();
  const boss = makeUser({ id: 'admin-1', name: 'Dev Admin', role: 'ADMIN' });

  // The same routes, with every page that loads on demand (log in, sign up,
  // Manage events) taking as long as it can on a slow network.
  const onSlowNetwork = (list: RouteObject[]): RouteObject[] =>
    list.map((route) => {
      const load = route.lazy as (() => Promise<object>) | undefined;
      return {
        ...route,
        ...(route.children && { children: onSlowNetwork(route.children) }),
        ...(load && {
          lazy: async () => {
            await delay(600);
            return load();
          },
        }),
      } as RouteObject;
    });
  // Long enough for the typing wait and for a slow page to arrive.
  const afterArriving = () => new Promise((resolve) => setTimeout(resolve, 900));

  const open = async (from: string, as?: PublicUser) => {
    replyWith(() => paged({ page: 1 }));
    server.use(
      http.get('/api/admin/events', () => paged({ page: 1 })), // Manage events
      http.get('/api/bookings/me', () => pageReply([])),
      http.post('/api/auth/logout', () => okReply(null)),
    );
    const app = renderApp({ route: from, signedIn: as, routeTree: onSlowNetwork(routes) });
    await screen.findByRole('article', { name: 'Rock Night' }, { timeout: 3000 }).catch(() =>
      // Manage events shows a table, not cards.
      screen.findByRole('table', { name: 'Events' }),
    );
    return app;
  };

  const topBar = () => within(screen.getByRole('banner'));
  const mainLink = (name: string) =>
    within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name });

  const ways: Way[] = [
    {
      way: 'the Events link, with a filter on',
      from: '/events?category=concert',
      go: ({ user }) => user.click(mainLink('Events')),
      to: '/events',
    },
    {
      way: 'the Events link, with no filter on',
      from: '/events',
      go: ({ user }) => user.click(mainLink('Events')),
      to: '/events',
    },
    {
      way: 'the logo',
      from: '/events?category=concert',
      go: ({ user }) => user.click(topBar().getByRole('link', { name: 'Event Booking' })),
      to: '/events',
    },
    {
      way: 'the phone menu',
      from: '/events?category=concert',
      go: async ({ user }) => {
        await user.click(topBar().getByRole('button', { name: 'Open menu' }));
        const menu = within(await screen.findByRole('dialog', { name: 'Menu' }));
        await user.click(menu.getByRole('link', { name: 'Events' }));
      },
      to: '/events',
    },
    {
      way: 'Log out in the account menu',
      from: '/events?category=concert',
      as: member,
      go: async ({ user }) => {
        await user.click(topBar().getByRole('button', { name: /^Account menu/ }));
        await user.click(await screen.findByRole('menuitem', { name: 'Log out' }));
      },
      to: '/events',
    },
    {
      way: 'the My bookings link',
      from: '/events',
      as: member,
      go: ({ user }) => user.click(mainLink('My bookings')),
      to: '/bookings',
    },
    {
      way: 'the Manage events link',
      from: '/events',
      as: boss,
      go: ({ user }) => user.click(mainLink('Manage events')),
      to: '/admin/events',
    },
    {
      way: 'the Manage events link, when already there',
      from: '/admin/events?category=concert',
      as: boss,
      go: ({ user }) => user.click(mainLink('Manage events')),
      to: '/admin/events',
    },
    {
      way: 'the Log in link',
      from: '/events',
      go: ({ user }) => user.click(topBar().getByRole('link', { name: 'Log in' })),
      to: '/login?redirect=%2Fevents',
    },
    {
      way: 'the Sign up link',
      from: '/events',
      go: ({ user }) => user.click(topBar().getByRole('link', { name: 'Sign up' })),
      to: '/register',
    },
    {
      way: "a guest's Book button",
      from: '/events',
      go: ({ user }) => user.click(screen.getByRole('button', { name: 'Book Rock Night' })),
      to: '/login?redirect=%2Fevents%2Fevt-1%3Fbook%3D1',
    },
  ];

  it.each(ways)('$way drops it', async ({ from, as, go, to }) => {
    const app = await open(from, as);

    await app.user.type(screen.getByLabelText('Search by name'), 'rock');
    await go(app);
    await afterArriving();

    expect(app.url()).toBe(to);
    // Where the box is still on screen, it must be empty again.
    const box = screen.queryByLabelText('Search by name');
    if (box) expect(box).toHaveValue('');
  });

  it('the Forward button drops it', async () => {
    const { user, url, router } = await open('/events');
    await user.click(screen.getByRole('button', { name: 'Concert' }));
    await router.navigate(-1);
    await waitFor(() => expect(url()).toBe('/events'));

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    await router.navigate(1);
    await afterArriving();

    expect(url()).toBe('/events?category=concert');
    expect(screen.getByLabelText('Search by name')).toHaveValue('');
  });

  it('typing again while the next page is still loading keeps you on the list', async () => {
    const { user, url } = await open('/events');

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    await user.click(topBar().getByRole('link', { name: 'Log in' }));
    await user.type(screen.getByLabelText('Search by name'), 'jazz'); // the newer action
    await afterArriving();

    expect(url()).toBe('/events?name=jazz');
    expect(screen.getByLabelText('Search by name')).toHaveValue('jazz');
  });

  it('Next keeps it: the same list, filtered, from its first page', async () => {
    const { user, url } = await open('/events');

    await user.type(screen.getByLabelText('Search by name'), 'rock');
    await user.click(screen.getByRole('link', { name: 'Next' }));
    await afterArriving();

    expect(url()).toBe('/events?name=rock');
  });
});

describe('EventsPage: the four states', () => {
  it('shows card skeletons while the first page loads', async () => {
    replyWith(async () => {
      await delay(100);
      return pageReply([rock]);
    });
    await openEvents();

    expect(await screen.findByRole('status', { name: 'Loading events' })).toBeInTheDocument();
    await screen.findByRole('article', { name: 'Rock Night' });
    expect(screen.queryByRole('status', { name: 'Loading events' })).not.toBeInTheDocument();
  });

  it('says there are no events yet when nothing is on and no filter is set', async () => {
    replyWith(() => pageReply([]));
    await openEvents();

    expect(await screen.findByText('No upcoming events yet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('says nothing matches when filters are set, with a way to clear them', async () => {
    replyWith(() => pageReply([]));
    const { user, url } = await openEvents('/events?category=sports');

    expect(await screen.findByText('No events match your filters')).toBeVisible();
    const buttons = screen.getAllByRole('button', { name: 'Clear filters' });
    await user.click(buttons.at(-1)!);

    expect(url()).toBe('/events');
  });

  it('does not speak of words when only a chip is filtering', async () => {
    replyWith(() => pageReply([]));
    await openEvents('/events?free=1');

    expect(await screen.findByText('No events match your filters')).toBeVisible();
    expect(screen.getByText('Change the filters, or clear them.')).toBeVisible();
  });

  it('shows the error with Try again, which loads the events', async () => {
    let calls = 0;
    replyWith(() => (++calls === 1 ? failReply(500, { message: 'boom' }) : pageReply([rock])));
    const { user } = await openEvents();

    expect(await screen.findByText("Couldn't load events")).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('article', { name: 'Rock Night' })).toBeVisible();
  });

  it('shows the events, and how many match', async () => {
    replyWith(() => pageReply([rock, marathon, hamlet]));
    await openEvents();

    expect(await screen.findAllByRole('article')).toHaveLength(3);
    expect(screen.getByText('3 events')).toBeVisible();
  });
});

describe('EventsPage: pages', () => {
  it('shows no pagination when everything fits on one page', async () => {
    replyWith(() => pageReply([rock]));
    await openEvents();

    await screen.findByRole('article', { name: 'Rock Night' });
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument();
  });

  it('links to the next page, keeping the filters', async () => {
    replyWith(() => paged({ page: 1 }));
    const { user, url } = await openEvents('/events?category=concert');
    await screen.findByRole('article', { name: 'Rock Night' });

    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(pagination).getByText('Page 1 of 3')).toBeVisible();
    expect(within(pagination).queryByRole('link', { name: 'Previous' })).not.toBeInTheDocument();
    await user.click(within(pagination).getByRole('link', { name: 'Next' }));

    expect(url()).toBe('/events?category=concert&page=2');
  });

  it('leaves page 1 out of the URL when going back to it', async () => {
    replyWith(({ params }) => paged({ page: Number(params.page) }));
    const { user, url } = await openEvents('/events?page=2');
    await screen.findByText('Page 2 of 3');

    await user.click(screen.getByRole('link', { name: 'Previous' }));

    expect(url()).toBe('/events');
  });

  it('loads the next page ahead of time', async () => {
    const sent = replyWith(({ params }) => paged({ page: Number(params.page) }));
    await openEvents();

    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({ path: '/api/events', params: { page: '2' } }),
      ),
    );
  });
});

describe('EventsPage: event cards', () => {
  it('shows the date, name, venue, price and seats, and links to the event', async () => {
    replyWith();
    await openEvents();

    const rockCard = within(await screen.findByRole('article', { name: 'Rock Night' }));
    expect(rockCard.getByText('SAT, 6 MAR · 6:30 PM')).toBeVisible();
    expect(rockCard.getByRole('link', { name: 'Rock Night' })).toHaveAttribute(
      'href',
      '/events/evt-1',
    );
    expect(rockCard.getByText('Palace Grounds')).toBeVisible();
    expect(rockCard.getByText('₹500')).toBeVisible();
    expect(rockCard.getByText('48 seats left')).toBeVisible();
    expect(rockCard.getByRole('button', { name: 'Book Rock Night' })).toBeEnabled();
  });

  it('shows "Free" and "Only 6 left" when few seats remain', async () => {
    replyWith();
    await openEvents();

    const marathonCard = within(await screen.findByRole('article', { name: 'City Marathon' }));
    expect(marathonCard.getByText('Free')).toBeVisible();
    expect(marathonCard.getByText('Only 6 left')).toBeVisible();
    expect(marathonCard.getByRole('button', { name: 'Book City Marathon' })).toBeVisible();
  });

  it('turns Book off and shows "Sold out" on it when no seats are left', async () => {
    replyWith();
    await openEvents();

    const hamletCard = within(await screen.findByRole('article', { name: 'Hamlet' }));
    const button = hamletCard.getByRole('button', { name: 'Book Hamlet, Sold out' });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(/^Sold out$/);
    expect(hamletCard.getAllByText('Sold out')).toHaveLength(1); // not again in a badge
  });

  it('sends a guest who presses Book to log in, then back to that event', async () => {
    replyWith();
    const { user, url } = await openEvents();

    await user.click(await screen.findByRole('button', { name: 'Book Rock Night' }));

    await waitFor(() => expect(url()).toBe('/login?redirect=%2Fevents%2Fevt-1%3Fbook%3D1'));
  });

  it('turns Book off while the session is still loading', async () => {
    replyWith();
    renderApp({ route: '/events', sessionLoading: true });

    expect(await screen.findByRole('button', { name: 'Book Rock Night' })).toBeDisabled();
    expect(card('Rock Night')).toBeVisible();
  });
});
