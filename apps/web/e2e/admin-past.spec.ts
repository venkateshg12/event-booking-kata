import { expect, test } from '@playwright/test';

import { ADMIN } from './support/accounts';
import { expectNoA11yViolations, WHILE_A_MENU_IS_OPEN } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// P2: the past tab shows a started event with its menu turned off.
test('a started event moves to Past, where it cannot be changed', async ({ page }) => {
  await logIn(page, ADMIN);
  // The API takes no past start time, so the event starts while the test waits.
  const startsAt = new Date(Date.now() + 3000);
  const created = await page.request.post('/api/events', {
    data: {
      code: 'PAST-E2E',
      name: 'Matinee',
      venue: 'Town Hall',
      category: 'theatre',
      startsAt: startsAt.toISOString(),
      price: 10000,
      seatsAvailable: 20,
    },
  });
  expect(created.status()).toBe(201);
  await expect.poll(() => Date.now()).toBeGreaterThan(startsAt.getTime());

  await page.goto('/admin/events');
  await expect(page.getByRole('row', { name: /Rock Night/ })).toBeVisible();
  await expect(page.getByText('Matinee')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Past' }).click();
  await expect(page).toHaveURL(/\?tab=past$/);
  await expect(page.getByRole('row', { name: /Matinee/ })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Actions for Matinee' }).click();
  await expect(page.getByText('This event has started')).toBeVisible();
  for (const name of ['Edit', 'Add seats', 'Delete']) {
    await expect(page.getByRole('menuitem', { name })).toBeDisabled();
  }
  await expectNoA11yViolations(page, WHILE_A_MENU_IS_OPEN);
  await page.keyboard.press('Escape');

  await page.goto('/admin/stats?tab=past');
  await expect(page.getByText('Past events', { exact: true })).toBeVisible();
  await expect(page.getByRole('row', { name: /Matinee/ })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  await page.reload();
  await expect(page.getByRole('row', { name: /Matinee/ })).toBeVisible();
  await expectNoA11yViolations(page);
});
