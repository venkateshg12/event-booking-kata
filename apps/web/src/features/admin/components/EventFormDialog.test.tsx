import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';

import { queryClient } from '@/lib/queryClient';
import { chooseFromMenu, marathon, openAdmin, rock, rowFor } from '@/test/admin';
import { failReply, okReply } from '@/test/envelope';

type User = Awaited<ReturnType<typeof openAdmin>>['user'];

// 2099-03-01 6:30 PM in Asia/Kolkata is 13:00 UTC.
const STARTS_LOCAL = '2099-03-01T18:30';
const STARTS_ISO = '2099-03-01T13:00:00.000Z';

const dialog = async (name: string) => within(await screen.findByRole('dialog', { name }));

async function openNew(options?: Parameters<typeof openAdmin>[1]) {
  const opened = await openAdmin([rock, marathon], options);
  await opened.user.click(screen.getByRole('button', { name: 'New event' }));
  return { ...opened, form: await dialog('New event') };
}

async function openEdit(name = 'Rock Night', options?: Parameters<typeof openAdmin>[1]) {
  const opened = await openAdmin([rock, marathon], options);
  await chooseFromMenu(opened.user, name, 'Edit');
  return { ...opened, form: await dialog('Edit event') };
}

type Form = ReturnType<typeof within>;
type Values = Partial<{
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  price: string;
  seats: string;
}>;

// Fills the form. `startsAt` is a local date-time, set the way a browser does.
async function fill(user: User, form: Form, values: Values) {
  const text = async (label: string, value: string | undefined) => {
    if (value === undefined) return;
    const field = form.getByLabelText(label);
    await user.clear(field);
    if (value) await user.type(field, value);
  };
  await text('Code', values.code);
  await text('Name', values.name);
  await text('Venue', values.venue);
  if (values.category) await user.selectOptions(form.getByLabelText('Category'), values.category);
  if (values.startsAt !== undefined) {
    fireEvent.change(form.getByLabelText('Starts'), { target: { value: values.startsAt } });
  }
  await text('Price (₹)', values.price);
  await text('Seats', values.seats);
}

const good: Values = {
  code: 'jazz-2099',
  name: '  Jazz Evening ',
  venue: 'Town Hall',
  category: 'concert',
  startsAt: STARTS_LOCAL,
  price: '499.50',
  seats: '100',
};

describe('EventFormDialog: New event', () => {
  it('has Code, Name, Venue, Category, Starts, Price (₹) and Seats', async () => {
    const { form } = await openNew();

    for (const label of ['Code', 'Name', 'Venue', 'Category', 'Starts', 'Price (₹)', 'Seats']) {
      expect(form.getByLabelText(label)).toBeVisible();
    }
    expect(form.getByLabelText('Starts')).toHaveAttribute('type', 'datetime-local');
    expect(form.getByRole('button', { name: 'Create event' })).toBeVisible();
  });

  it('offers the four categories', async () => {
    const { form } = await openNew();

    const options = within(form.getByLabelText('Category')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(
      expect.arrayContaining(['Concert', 'Conference', 'Sports', 'Theatre']),
    );
  });

  it('shows the code in capitals as it is typed (E1)', async () => {
    const { form, user } = await openNew();

    await user.type(form.getByLabelText('Code'), 'rock-2027');

    expect(form.getByLabelText('Code')).toHaveValue('ROCK-2027');
  });

  it('sends the code in capitals, the price in paise, the start as an ISO time and the seats', async () => {
    const { api, form, user } = await openNew();

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(api.creates).toHaveLength(1));
    expect(api.creates[0]).toEqual({
      code: 'JAZZ-2099',
      name: 'Jazz Evening',
      venue: 'Town Hall',
      category: 'concert',
      startsAt: STARTS_ISO,
      price: 49950,
      seatsAvailable: 100,
      description: null,
    });
  });

  it.each([
    ['500', 50000],
    ['0', 0],
    ['499.5', 49950],
    ['0.07', 7],
    ['19.99', 1999], // 19.99 × 100 is 1998.9999999999998 in floating point
  ])('turns ₹%s into %i paise', async (rupees, paise) => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, price: rupees });
    await user.click(form.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(api.creates).toHaveLength(1));
    expect(api.creates[0]).toMatchObject({ price: paise });
  });

  it('on success: closes, shows the toast "Event saved", and the table shows the new event', async () => {
    const { api, form, user } = await openNew();
    const before = api.lists.length;

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));

    expect(await screen.findByText('Event saved')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New event' })).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(api.lists.length).toBeGreaterThan(before));
    await waitFor(() => expect(rowFor('Jazz Evening').getByText('JAZZ-2099')).toBeVisible());
  });

  it('reloads the event lists and the admin tables, so a new event shows everywhere', async () => {
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [], meta: {} });
    queryClient.setQueryData(['admin', 'events', { page: 9 }], { items: [], meta: {} });
    const { form, user } = await openNew();

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));
    await screen.findByText('Event saved');

    await waitFor(() =>
      expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['admin', 'events', { page: 9 }])?.isInvalidated).toBe(true);
  });

  it('sends nothing when Cancel or Escape closes it, and opens empty next time', async () => {
    const { api, form, user } = await openNew();
    await fill(user, form, { code: 'abc', name: 'Half done' });

    await user.click(form.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New event' })).not.toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: 'New event' }));
    const again = await dialog('New event');

    expect(api.creates).toEqual([]);
    expect(again.getByLabelText('Code')).toHaveValue('');
    expect(again.getByLabelText('Name')).toHaveValue('');

    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'New event' })).not.toBeInTheDocument(),
    );
    expect(api.creates).toEqual([]);
  });
});

describe('EventFormDialog: what the form checks before sending', () => {
  const submit = (form: Form) => form.getByRole('button', { name: 'Create event' });

  it('shows every problem at once under its field, and sends nothing', async () => {
    const { api, form, user } = await openNew();

    await user.click(submit(form));

    expect(form.getByLabelText('Code')).toHaveAccessibleDescription(/Use 3 to 20 letters/);
    expect(form.getByLabelText('Name')).toHaveAccessibleDescription(/Enter a name/);
    expect(form.getByLabelText('Venue')).toHaveAccessibleDescription(/Enter a venue/);
    expect(form.getByLabelText('Starts')).toHaveAccessibleDescription(/Choose a start time/);
    expect(form.getByLabelText('Price (₹)')).toHaveAccessibleDescription(/Enter a price in rupees/);
    expect(form.getByLabelText('Seats')).toHaveAccessibleDescription(/Enter a whole number/);
    expect(form.getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true');
    expect(api.creates).toEqual([]);
  });

  it('asks for a start time in the future (E5)', async () => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, startsAt: '2020-01-10T18:30' });
    await user.click(submit(form));

    expect(form.getByLabelText('Starts')).toHaveAccessibleDescription(
      /Start time must be in the future/,
    );
    expect(api.creates).toEqual([]);
  });

  it.each(['', '-5', 'abc', '10.999'])('rejects the price "%s"', async (price) => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, price });
    await user.click(submit(form));

    expect(form.getByLabelText('Price (₹)')).toHaveAccessibleDescription(/Enter a price in rupees/);
    expect(api.creates).toEqual([]);
  });

  it.each(['', '0', '1.5', '-3'])('rejects %j seats', async (seats) => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, seats });
    await user.click(submit(form));

    expect(form.getByLabelText('Seats')).toHaveAccessibleDescription(
      /Enter a whole number of seats, 1 or more/,
    );
    expect(api.creates).toEqual([]);
  });

  it.each(['3000000.01', '99999999999999999999'])(
    'rejects the price "%s": more than ₹30,00,000',
    async (price) => {
      const { api, form, user } = await openNew();

      await fill(user, form, { ...good, price });
      await user.click(submit(form));

      expect(form.getByLabelText('Price (₹)')).toHaveAccessibleDescription(
        /Price can be at most ₹30,00,000/,
      );
      expect(api.creates).toEqual([]);
    },
  );

  it.each(['1000001', '99999999999999999999'])(
    'rejects %j seats: more than 1,000,000',
    async (seats) => {
      const { api, form, user } = await openNew();

      await fill(user, form, { ...good, seats });
      await user.click(submit(form));

      expect(form.getByLabelText('Seats')).toHaveAccessibleDescription(
        /Seats must be a whole number from 1 to 1,000,000/,
      );
      expect(api.creates).toEqual([]);
    },
  );

  it('takes the largest price and seats: ₹30,00,000 and 1,000,000', async () => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, price: '3000000', seats: '1000000' });
    await user.click(submit(form));

    await waitFor(() => expect(api.creates).toHaveLength(1));
    expect(api.creates[0]).toMatchObject({ price: 300_000_000, seatsAvailable: 1_000_000 });
  });

  it('rejects a code that is too short', async () => {
    const { api, form, user } = await openNew();

    await fill(user, form, { ...good, code: 'ab' });
    await user.click(submit(form));

    expect(form.getByLabelText('Code')).toHaveAccessibleDescription(
      /Use 3 to 20 letters, numbers or hyphens/,
    );
    expect(api.creates).toEqual([]);
  });
});

describe('EventFormDialog: when the server says no', () => {
  it('409 code used: shows "Event code is already used" under Code, and keeps the form open', async () => {
    const { form, user } = await openNew({
      create: () => failReply(409, { message: 'Event code is already used' }),
    });

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));

    const code = form.getByLabelText('Code');
    await waitFor(() => expect(code).toHaveAttribute('aria-invalid', 'true'));
    expect(code).toHaveAccessibleDescription(/Event code is already used/);
    expect(code).toHaveValue('JAZZ-2099');
    expect(form.getByLabelText('Venue')).toHaveValue('Town Hall');
    expect(screen.queryByRole('dialog', { name: 'Could not save' })).not.toBeInTheDocument();
    expect(screen.queryByText('Event saved')).not.toBeInTheDocument();
    expect(form.getByRole('button', { name: 'Create event' })).toBeEnabled();
  });

  it('a field named in a 400 is shown under that field', async () => {
    const { form, user } = await openNew({
      create: () => failReply(400, { message: 'Name is too long', field: 'name' }),
    });

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));

    await waitFor(() =>
      expect(form.getByLabelText('Name')).toHaveAccessibleDescription(/Name is too long/),
    );
  });

  it('any other failure shows the "Could not save" popup and keeps what was typed', async () => {
    const { form, user } = await openNew({
      create: () => failReply(500, { message: 'boom' }),
    });

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));

    const popup = within(await screen.findByRole('dialog', { name: 'Could not save' }));
    expect(popup.getByText('Something went wrong. Please try again.')).toBeVisible();
    await user.click(popup.getByRole('button', { name: 'OK' }));
    expect(form.getByLabelText('Code')).toHaveValue('JAZZ-2099');
  });

  it('sends only once and says "Saving…" while the request is on its way', async () => {
    const { api, form, user } = await openNew({
      create: async () => {
        await delay(150);
        return okReply(rock, { status: 201 });
      },
    });

    await fill(user, form, good);
    await user.click(form.getByRole('button', { name: 'Create event' }));
    expect(form.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Event saved')).toBeVisible();
    expect(api.creates).toHaveLength(1);
  });
});

describe('EventFormDialog: Edit event', () => {
  it('opens with the event filled in, the price in rupees and the start in local time', async () => {
    const { form } = await openEdit();

    expect(form.getByLabelText('Code')).toHaveValue('ROCK-2027');
    expect(form.getByLabelText('Name')).toHaveValue('Rock Night');
    expect(form.getByLabelText('Venue')).toHaveValue('Palace Grounds');
    expect(form.getByLabelText('Category')).toHaveValue('concert');
    expect(form.getByLabelText('Starts')).toHaveValue('2099-03-06T18:30');
    expect(form.getByLabelText('Price (₹)')).toHaveValue('500');
    expect(form.getByRole('button', { name: 'Save changes' })).toBeVisible();
  });

  it('shows a price with paise as 499.50, and a free event as 0', async () => {
    const odd = { ...rock, price: 49950 };
    const opened = await openAdmin([odd, marathon]);
    await chooseFromMenu(opened.user, 'Rock Night', 'Edit');
    expect((await dialog('Edit event')).getByLabelText('Price (₹)')).toHaveValue('499.50');

    await opened.user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit event' })).not.toBeInTheDocument(),
    );
    await chooseFromMenu(opened.user, 'City Marathon', 'Edit');
    expect((await dialog('Edit event')).getByLabelText('Price (₹)')).toHaveValue('0');
  });

  it('has no Seats field: seats change only by booking, cancelling and Add seats (E6)', async () => {
    const { form } = await openEdit();

    expect(form.queryByLabelText('Seats')).not.toBeInTheDocument();
  });

  it('sends the changed event to PUT, without seats, and shows it in the table', async () => {
    const { api, form, user } = await openEdit();

    await fill(user, form, { name: 'Rock Night Reloaded', price: '600' });
    await user.click(form.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Event saved')).toBeVisible();
    expect(api.updates).toEqual([
      {
        id: 'evt-1',
        body: {
          code: 'ROCK-2027',
          name: 'Rock Night Reloaded',
          venue: 'Palace Grounds',
          category: 'concert',
          startsAt: rock.startsAt,
          price: 60000,
          description: null,
        },
      },
    ]);
    await waitFor(() => expect(rowFor('Rock Night Reloaded').getByText('48')).toBeVisible()); // seats untouched
  });

  it("reloads the lists, that event's page, its bookings (names show on them) and the admin tables", async () => {
    queryClient.setQueryData(['events', 'list', { page: 1 }], { items: [], meta: {} });
    queryClient.setQueryData(['events', 'detail', 'evt-1'], rock);
    queryClient.setQueryData(['events', 'detail', 'evt-2'], marathon);
    queryClient.setQueryData(['bookings', 'list', 'all'], []);
    queryClient.setQueryData(['admin', 'events', { page: 9 }], { items: [], meta: {} });
    const { form, user } = await openEdit();

    await fill(user, form, { name: 'Rock Night Reloaded' });
    await user.click(form.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Event saved');

    await waitFor(() =>
      expect(queryClient.getQueryState(['events', 'detail', 'evt-1'])?.isInvalidated).toBe(true),
    );
    expect(queryClient.getQueryState(['events', 'list', { page: 1 }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['bookings', 'list', 'all'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['admin', 'events', { page: 9 }])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['events', 'detail', 'evt-2'])?.isInvalidated).toBe(false);
  });

  it('409 code used: shows it under Code, like when creating', async () => {
    const { form, user } = await openEdit('Rock Night', {
      update: () => failReply(409, { message: 'Event code is already used' }),
    });

    await fill(user, form, { code: 'run-2027' });
    await user.click(form.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(form.getByLabelText('Code')).toHaveAccessibleDescription(/Event code is already used/),
    );
    expect(screen.queryByRole('dialog', { name: 'Could not save' })).not.toBeInTheDocument();
  });

  it.each([
    [409, 'This event has already started'],
    [404, 'Event not found'],
  ])(
    '%i: shows the "Could not save" popup with the server\'s message, closes the form and reloads the table',
    async (status, message) => {
      const { api, form, user } = await openEdit('Rock Night', {
        update: () => failReply(status, { message }),
      });
      const before = api.lists.length;
      queryClient.setQueryData(['events', 'detail', 'evt-2'], marathon);

      await fill(user, form, { name: 'Too late' });
      await user.click(form.getByRole('button', { name: 'Save changes' }));

      const popup = within(await screen.findByRole('dialog', { name: 'Could not save' }));
      expect(popup.getByText(message)).toBeVisible();
      expect(screen.queryByRole('dialog', { name: 'Edit event' })).not.toBeInTheDocument();
      await waitFor(() => expect(api.lists.length).toBeGreaterThan(before));
      expect(queryClient.getQueryState(['events', 'detail', 'evt-2'])?.isInvalidated).toBe(true);
      expect(screen.queryByText('Event saved')).not.toBeInTheDocument();
    },
  );
});
