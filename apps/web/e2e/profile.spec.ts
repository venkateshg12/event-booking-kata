import { expect, test } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

test('a new name shows in the top bar, and a new password logs the other device out', async ({
  page,
  browser,
}) => {
  await logIn(page, USER);
  const other = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
  const phone = await other.newPage();
  await logIn(phone, USER);

  await page.getByRole('button', { name: /^Account menu for / }).click();
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel('Name').fill('Meera Iyer');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('button', { name: 'Account menu for Meera Iyer, MI' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name')).toHaveValue('Meera Iyer');

  await page.getByLabel('Current password', { exact: true }).fill(USER.password);
  await page.getByLabel('New password', { exact: true }).fill('meera-secret-456');
  await page.getByLabel('Confirm new password', { exact: true }).fill('meera-secret-456');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed. Other devices were logged out.')).toBeVisible();

  // This device stays logged in; the other is out at its next request.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await phone.goto('/bookings');
  await expect(phone).toHaveURL(/\/login/);
  await other.close();

  await page.getByRole('button', { name: /^Account menu for / }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  // Wait until it is done: opening /login now would cut the request off.
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
  await logIn(page, { email: USER.email, password: 'meera-secret-456' });
});
