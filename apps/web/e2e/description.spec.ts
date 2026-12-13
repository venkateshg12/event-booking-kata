import { expect, test } from '@playwright/test';

import { ADMIN } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

test('an admin writes a description, a visitor reads it, and it can be removed', async ({
  page,
  browser,
}) => {
  await logIn(page, ADMIN);
  await page.goto('/admin/events');
  const edit = async () => {
    await page.getByRole('button', { name: 'Actions for Rock Night' }).click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    return page.getByRole('dialog', { name: 'Edit event' });
  };
  let dialog = await edit();
  await dialog
    .getByRole('textbox', { name: 'Description' })
    .fill('Doors at 6.\n<b>No</b> cameras.');
  await expect(dialog.getByText('30/2000')).toBeVisible();
  await expectNoA11yViolations(page);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Event saved')).toBeVisible();

  const visitors = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
  const guest = await visitors.newPage();
  await guest.goto('/events');
  await guest.getByRole('link', { name: 'Rock Night' }).click();
  const about = guest.getByRole('region', { name: 'About this event' });
  await expect(about.getByText('<b>No</b> cameras.')).toBeVisible();
  await expectNoA11yViolations(guest);
  await guest.evaluate(() => localStorage.setItem('theme', 'dark'));
  await guest.reload();
  await expect(about).toBeVisible();
  await expectNoA11yViolations(guest);

  dialog = await edit();
  await dialog.getByRole('textbox', { name: 'Description' }).fill('');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  await expect(about).toHaveCount(0);
  await visitors.close();
});
