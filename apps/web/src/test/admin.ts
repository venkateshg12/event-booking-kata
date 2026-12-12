import type { PublicEvent } from '@event-booking/shared';
import { screen, within } from '@testing-library/react';

import { makeEvent } from './factories/event';
import { makeUser } from './factories/user';
import { fakeAdminApi } from './fakeAdminApi';
import { renderApp } from './renderApp';

export const admin = makeUser({ id: 'admin-1', name: 'Dev Admin', role: 'ADMIN' });

// Events far in the future, so "started" never depends on today's date.
// 2099-03-06T13:00:00Z is 6 Mar, 6:30 PM in Asia/Kolkata (the tests' TZ).
export const rock = makeEvent({ startsAt: '2099-03-06T13:00:00.000Z' }); // ROCK-2027, ₹500, 48 seats
export const marathon = makeEvent({
  id: 'evt-2',
  code: 'RUN-2027',
  name: 'City Marathon',
  venue: 'Cubbon Park',
  category: 'sports',
  startsAt: '2099-03-08T10:30:00.000Z', // 8 Mar, 4 PM
  price: 0,
  seatsAvailable: 6,
});
export const hamlet = makeEvent({
  id: 'evt-3',
  code: 'HAMLET-2027',
  name: 'Hamlet',
  venue: 'Ranga Shankara',
  category: 'theatre',
  startsAt: '2099-03-20T13:00:00.000Z', // 20 Mar, 6:30 PM
  price: 75000,
  seatsAvailable: 0,
});

// Opens /admin/events as an admin and waits for the table.
export async function openAdmin(
  events: PublicEvent[] = [rock, marathon, hamlet],
  options: Parameters<typeof fakeAdminApi>[1] = {},
  route = '/admin/events',
) {
  const api = fakeAdminApi(events, options);
  const result = renderApp({ route, signedIn: admin });
  await screen.findByRole('heading', { level: 1, name: 'Manage events' });
  await screen.findByRole('table', { name: 'Events' });
  return { ...result, api };
}

export const table = () => within(screen.getByRole('table', { name: 'Events' }));

// The table row of one event, found by its name.
export function rowFor(name: string) {
  const row = table()
    .getAllByRole('row')
    .find((candidate) => within(candidate).queryByText(name));
  if (!row) throw new Error(`No row for ${name}`);
  return within(row);
}

// Presses ⋯ on an event's row and picks one item of its menu.
export async function chooseFromMenu(
  user: ReturnType<typeof renderApp>['user'],
  eventName: string,
  item: 'Edit' | 'Add seats' | 'Delete',
) {
  await user.click(rowFor(eventName).getByRole('button', { name: `Actions for ${eventName}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}
