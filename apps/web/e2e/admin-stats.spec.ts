import { expect, test, type Page } from '@playwright/test';

import { ADMIN } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

const tile = (page: Page, label: string) =>
  page
    .locator('dl[aria-label="Totals"] > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');
const rockRow = (page: Page) =>
  page.getByRole('table', { name: 'Stats by event' }).getByRole('row', { name: /Rock Night/ });
const openStats = async (page: Page) => {
  await page.getByRole('link', { name: 'Stats', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Stats' })).toBeVisible();
};

test('the admin stats change after a booking and after a cancel', async ({ page }) => {
  await logIn(page, ADMIN);
  await openStats(page);
  await expect(tile(page, 'Upcoming events')).toHaveText('5');
  await expect(tile(page, 'Tickets sold')).toHaveText('0');
  await expect(tile(page, 'Revenue')).toHaveText('₹0');
  await expect(tile(page, 'Average fill')).toHaveText('0%');
  await expect(rockRow(page)).toContainText('0 / 48');
  await expectNoA11yViolations(page);

  // Admins book too (B3). Everything below is without a reload.
  await page.getByRole('link', { name: 'Events', exact: true }).click();
  await page.getByRole('button', { name: 'Book Rock Night' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rock Night' });
  await dialog.getByRole('button', { name: 'More tickets' }).click();
  await dialog.getByRole('button', { name: 'Book 2 tickets' }).click();
  const confirmed = page.getByRole('dialog', { name: 'Booking confirmed' });
  await expect(confirmed).toBeVisible();
  await confirmed.getByRole('button', { name: 'View my bookings' }).click();

  await openStats(page);
  await expect(tile(page, 'Tickets sold')).toHaveText('2');
  await expect(tile(page, 'Revenue')).toHaveText('₹1,000');
  await expect(rockRow(page)).toContainText('2 / 48');
  await expect(rockRow(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '4');

  await page.getByRole('link', { name: 'My bookings' }).click();
  await page.getByRole('button', { name: 'Cancel booking for Rock Night' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByText('Booking cancelled')).toBeVisible();

  await openStats(page);
  await expect(tile(page, 'Tickets sold')).toHaveText('0');
  await expect(rockRow(page)).toContainText('0 / 48');
});

test('on a phone only the table scrolls sideways, not the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await logIn(page, ADMIN);
  await page.goto('/admin/stats');
  const box = page.getByRole('region', { name: 'Stats by event, scrollable' });
  await expect(box).toBeVisible();

  const wider = (element: Element) => element.scrollWidth - element.clientWidth;
  expect(await page.locator('html').evaluate(wider)).toBe(0);
  expect(await box.evaluate(wider)).toBeGreaterThan(0);
});
