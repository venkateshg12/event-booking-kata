import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { chooseFromMenu, marathon, openAdmin, rock } from '@/test/admin';

// X8: the description field of the New and Edit event forms.
const dialog = async (name: string) => within(await screen.findByRole('dialog', { name }));

async function openNew() {
  const opened = await openAdmin([rock, marathon]);
  await opened.user.click(screen.getByRole('button', { name: 'New event' }));
  return { ...opened, form: await dialog('New event') };
}

async function openEdit(description: string | null) {
  const opened = await openAdmin([{ ...rock, description }, marathon]);
  await chooseFromMenu(opened.user, 'Rock Night', 'Edit');
  return { ...opened, form: await dialog('Edit event') };
}

type Opened = Awaited<ReturnType<typeof openNew>>;

async function fillTheRest({ user, form }: Opened) {
  await user.type(form.getByLabelText('Code'), 'JAZZ-2099');
  await user.type(form.getByLabelText('Name'), 'Jazz Evening');
  await user.type(form.getByLabelText('Venue'), 'Town Hall');
  fireEvent.change(form.getByLabelText('Starts'), { target: { value: '2099-03-01T18:30' } });
  await user.type(form.getByLabelText('Price (₹)'), '500');
  await user.type(form.getByLabelText('Seats'), '10');
}

const box = (form: Opened['form']) => form.getByRole('textbox', { name: 'Description' });

describe('EventFormDialog: description', () => {
  it('is a text area with a counter that follows the typing', async () => {
    const { form, user } = await openNew();

    expect(box(form).tagName).toBe('TEXTAREA');
    expect(box(form)).toHaveAccessibleDescription(/0\/2000/);

    await user.type(box(form), 'Doors at 6');

    expect(form.getByText('10/2000')).toBeVisible();
  });

  it('is sent trimmed, with its line breaks', async () => {
    const opened = await openNew();
    const { api, form, user } = opened;
    await fillTheRest(opened);

    await user.type(box(form), '  Doors at 6.{Enter}No cameras.  ');
    await user.click(form.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(api.creates).toHaveLength(1));
    expect(api.creates[0]).toMatchObject({ description: 'Doors at 6.\nNo cameras.' });
  });

  it('shows what is wrong past 2,000 characters, and sends nothing', async () => {
    const opened = await openNew();
    const { api, form, user } = opened;
    await fillTheRest(opened);

    fireEvent.change(box(form), { target: { value: 'a'.repeat(2001) } });
    await user.click(form.getByRole('button', { name: 'Create event' }));

    expect(box(form)).toHaveAccessibleDescription(/Description can be at most 2,000 characters/);
    expect(form.getByText('2001/2000')).toBeVisible();
    expect(api.creates).toEqual([]);
  });

  it('is filled in when editing, and clearing it saves null', async () => {
    const { api, form, user } = await openEdit('Doors at 6.\nNo cameras.');
    expect(box(form)).toHaveValue('Doors at 6.\nNo cameras.');

    await user.clear(box(form));
    await user.click(form.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(api.updates).toHaveLength(1));
    expect(api.updates[0]!.body).toMatchObject({ description: null });
  });

  it('starts empty for an event without one', async () => {
    const { form } = await openEdit(null);

    expect(box(form)).toHaveValue('');
  });
});
