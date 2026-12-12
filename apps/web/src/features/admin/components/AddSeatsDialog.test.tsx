import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { queryClient } from '@/lib/queryClient';
import { chooseFromMenu, marathon, openAdmin, rock, rowFor } from '@/test/admin';
import { failReply } from '@/test/envelope';

async function openAddSeats(name = 'Rock Night', options?: Parameters<typeof openAdmin>[1]) {
  const opened = await openAdmin([rock, marathon], options);
  await chooseFromMenu(opened.user, name, 'Add seats');
  const dialog = within(await screen.findByRole('dialog', { name: `Add seats to ${name}` }));
  return { ...opened, dialog };
}

describe('AddSeatsDialog', () => {
  it('shows the seats now, before anything is typed', async () => {
    const { dialog } = await openAddSeats();

    expect(dialog.getByLabelText('Seats to add')).toHaveValue(null);
    expect(dialog.getByText('Now 48')).toBeVisible();
  });

  it('shows "Now 48, after: 73" as the number is typed', async () => {
    const { dialog, user } = await openAddSeats();

    await user.type(dialog.getByLabelText('Seats to add'), '25');

    expect(dialog.getByText('Now 48, after: 73')).toBeVisible();
  });

  it('works from the seats of that event: "Now 6, after: 7"', async () => {
    const { dialog, user } = await openAddSeats('City Marathon');

    await user.type(dialog.getByLabelText('Seats to add'), '1');

    expect(dialog.getByText('Now 6, after: 7')).toBeVisible();
  });

  it('sends the number, says "Seats added" in a toast, closes, and the table shows the new seats', async () => {
    const { api, dialog, user } = await openAddSeats();

    await user.type(dialog.getByLabelText('Seats to add'), '25');
    await user.click(dialog.getByRole('button', { name: 'Add seats' }));

    expect(await screen.findByText('Seats added')).toBeVisible();
    expect(api.seatAdds).toEqual([{ id: 'evt-1', body: { seats: 25 } }]);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Add seats to Rock Night' }),
      ).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(rowFor('Rock Night').getByText('73')).toBeVisible());
  });

  it.each(['', '0', '-4', '1.5', 'e'])('rejects %j, and sends nothing', async (value) => {
    const { api, dialog, user } = await openAddSeats();

    if (value) await user.type(dialog.getByLabelText('Seats to add'), value);
    await user.click(dialog.getByRole('button', { name: 'Add seats' }));

    expect(dialog.getByLabelText('Seats to add')).toHaveAccessibleDescription(
      /Enter a whole number, 1 or more/,
    );
    expect(api.seatAdds).toEqual([]);
  });

  it.each(['1000001', '99999999999999999999'])(
    'rejects %j: more than 1,000,000, and sends nothing',
    async (value) => {
      const { api, dialog, user } = await openAddSeats();

      await user.type(dialog.getByLabelText('Seats to add'), value);
      await user.click(dialog.getByRole('button', { name: 'Add seats' }));

      expect(dialog.getByLabelText('Seats to add')).toHaveAccessibleDescription(
        /Seats must be a whole number from 1 to 1,000,000/,
      );
      expect(api.seatAdds).toEqual([]);
    },
  );

  it('sends nothing when it is closed', async () => {
    const { api, dialog, user } = await openAddSeats();

    await user.type(dialog.getByLabelText('Seats to add'), '25');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Add seats to Rock Night' }),
      ).not.toBeInTheDocument(),
    );
    expect(api.seatAdds).toEqual([]);
    expect(rowFor('Rock Night').getByText('48')).toBeVisible();
  });

  it("reloads the lists, that event's page and the admin tables", async () => {
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [], meta: {} });
    queryClient.setQueryData(['events', 'detail', 'evt-1'], rock);
    queryClient.setQueryData(['events', 'detail', 'evt-2'], marathon);
    queryClient.setQueryData(['admin', 'events', { page: 9 }], { items: [], meta: {} });
    const { dialog, user } = await openAddSeats();

    await user.type(dialog.getByLabelText('Seats to add'), '25');
    await user.click(dialog.getByRole('button', { name: 'Add seats' }));
    await screen.findByText('Seats added');

    await waitFor(() =>
      expect(queryClient.getQueryState(['events', 'detail', 'evt-1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['admin', 'events', { page: 9 }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['events', 'detail', 'evt-2'])?.isInvalidated).toBe(false);
  });

  it.each([
    [409, 'This event has already started'],
    [404, 'Event not found'],
  ])(
    '%i: shows the "Could not save" popup with the server\'s message, closes and reloads the table',
    async (status, message) => {
      const { api, dialog, user } = await openAddSeats('Rock Night', {
        addSeats: () => failReply(status, { message }),
      });
      const before = api.lists.length;

      await user.type(dialog.getByLabelText('Seats to add'), '25');
      await user.click(dialog.getByRole('button', { name: 'Add seats' }));

      const popup = within(await screen.findByRole('dialog', { name: 'Could not save' }));
      expect(popup.getByText(message)).toBeVisible();
      expect(
        screen.queryByRole('dialog', { name: 'Add seats to Rock Night' }),
      ).not.toBeInTheDocument();
      await waitFor(() => expect(api.lists.length).toBeGreaterThan(before));
      expect(screen.queryByText('Seats added')).not.toBeInTheDocument();
    },
  );
});
