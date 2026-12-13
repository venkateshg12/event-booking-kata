import type { PublicUser } from '@event-booking/shared';
import { fireEvent, screen } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { admin } from '@/test/admin';
import { pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

// "Today" and "This weekend" mean the viewer's days now, not the days they
// meant when the chip was pressed. March 2027: Friday the 5th to Monday the 8th.
type Range = { from: string; to: string };

// Whole local days in India (UTC+5:30), as the API is asked for them.
const days = (first: number, last = first): Range => ({
  from: new Date(2027, 2, first, 0, 0, 0, 0).toISOString(),
  to: new Date(2027, 2, last, 23, 59, 59, 999).toISOString(),
});

const changes = [
  { chip: 'today', night: 'from Friday into Saturday', day: 5, before: days(5), after: days(6) },
  { chip: 'today', night: 'from Sunday into Monday', day: 7, before: days(7), after: days(8) },
  {
    chip: 'weekend',
    night: 'from Saturday into Sunday',
    day: 6,
    before: days(6, 7),
    after: days(7),
  },
  {
    chip: 'weekend',
    night: 'from Sunday into Monday',
    day: 7,
    before: days(7),
    after: days(13, 14),
  },
];

type Page = { page: string; path: string; signedIn?: PublicUser };
const pages: Page[] = [
  { page: 'Events page', path: '/events' },
  { page: 'Manage events', path: '/admin/events', signedIn: admin },
];

// The one event in a list is named after the first day that was asked for,
// so what is on screen shows which days the list is for.
const listFor = (from: string | null) => `List from ${from ?? 'any day'}`;

function fakeLists() {
  const asked: Record<string, string>[] = [];
  const handle = ({ request }: { request: Request }) => {
    const params = new URL(request.url).searchParams;
    asked.push(Object.fromEntries(params));
    return pageReply([makeEvent({ name: listFor(params.get('from')) })]);
  };
  server.use(
    http.get('/api/events', handle),
    http.get('/api/events/search', handle),
    http.get('/api/admin/events', handle), // Manage events
  );
  return asked;
}

const shows = (from: string | null) => screen.findAllByText(listFor(from));
const minutes = (count: number) => vi.advanceTimersByTimeAsync(count * 60_000);

beforeEach(() => {
  // The clock is ours, and still ticks so that requests and waits work.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(pages)('$page: a day chip across midnight', ({ path, signedIn }) => {
  const open = async (query: string, from: string | null) => {
    const asked = fakeLists();
    const app = renderApp({ route: `${path}${query}`, signedIn });
    await shows(from);
    return { ...app, asked };
  };

  const expectMovedTo = async (range: Range, app: Awaited<ReturnType<typeof open>>) => {
    await shows(range.from);
    expect(app.asked).toContainEqual({ ...range, page: '1' });
  };

  it.each(changes)(
    'in a tab left open, $chip moves on $night',
    async ({ chip, day, before, after }) => {
      vi.setSystemTime(new Date(2027, 2, day, 23, 59, 30));
      const app = await open(`?when=${chip}`, before.from);

      await minutes(1.5);

      await expectMovedTo(after, app);
      expect(app.url()).toBe(`${path}?when=${chip}`); // the address does not change
    },
  );

  it.each(changes)(
    'on a laptop that slept, $chip moves on $night within a minute of waking',
    async ({ chip, day, before, after }) => {
      vi.setSystemTime(new Date(2027, 2, day, 22, 0));
      const app = await open(`?when=${chip}`, before.from);

      // Asleep: the clock jumps to the next morning, and no timer runs.
      vi.setSystemTime(new Date(2027, 2, day + 1, 8, 0));
      await minutes(1);

      await expectMovedTo(after, app);
    },
  );

  it('moves on at once when the person comes back to the tab', async () => {
    vi.setSystemTime(new Date(2027, 2, 5, 22, 0));
    const app = await open('?when=today', days(5).from);

    vi.setSystemTime(new Date(2027, 2, 6, 8, 0));
    fireEvent(document, new Event('visibilitychange'));
    fireEvent.focus(window);

    await expectMovedTo(days(6), app); // without waiting out a minute
  });

  it('keeps This weekend as it is from Friday into Saturday: the same two days', async () => {
    vi.setSystemTime(new Date(2027, 2, 5, 23, 59, 30));
    const app = await open('?when=weekend', days(6, 7).from);

    await minutes(1.5);

    await shows(days(6, 7).from);
    expect(app.asked.at(-1)).toEqual({ ...days(6, 7), page: '1' });
  });

  it.each([
    ['no filter', '', null],
    ['typed dates', '?from=2027-03-05', days(5).from],
  ])('asks for nothing new at midnight with %s', async (_case, query, from) => {
    vi.setSystemTime(new Date(2027, 2, 5, 23, 59, 30));
    const app = await open(query, from);
    const before = app.asked.length;

    await minutes(1.5);

    expect(app.asked).toHaveLength(before);
  });
});
