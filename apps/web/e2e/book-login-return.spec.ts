import { expect, test } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';

test.beforeAll(resetData);

test('a guest presses Book, logs in, and is back on the event with the dialog open', async ({
  page,
}) => {
  await page.goto('/events');

  await page.getByRole('button', { name: 'Book Rock Night' }).click();

  await expect(page).toHaveURL(/\/login\?redirect=/);
  await page.getByLabel('Email').fill(USER.email);
  await page.getByLabel('Password', { exact: true }).fill(USER.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  // Back on the event page, `?book=1` already taken out of the URL, dialog open.
  await expect(page).toHaveURL(/\/events\/[\w-]+$/);
  const dialog = page.getByRole('dialog', { name: 'Rock Night' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Book 1 ticket' })).toBeVisible();
  await expectNoA11yViolations(page);

  // Nothing was booked yet; closing leaves the page, and a reload does not reopen it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('48 seats left').first()).toBeVisible();
});

test('a guest who opens a login-only page is sent back to it after logging in', async ({
  page,
}) => {
  await page.goto('/bookings?tab=past');
  await expect(page).toHaveURL(/\/login\?redirect=/);

  await page.getByLabel('Email').fill(USER.email);
  await page.getByLabel('Password', { exact: true }).fill(USER.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page).toHaveURL(/\/bookings\?tab=past$/);
  await expect(page.getByRole('tab', { name: 'Past', selected: true })).toBeVisible();
});
