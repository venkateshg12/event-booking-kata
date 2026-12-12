import { expect, test, type Page } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

const seatsOnList = async (page: Page, seats: string) => {
  await page.goto('/events');
  await expect(page.getByRole('article', { name: 'Rock Night' }).getByText(seats)).toBeVisible();
};

test('book 2 tickets, see them in My bookings, cancel, and the seats come back', async ({
  page,
}) => {
  await logIn(page, USER);
  await seatsOnList(page, '48 seats left');

  // Book 2 from the event page.
  await page
    .getByRole('article', { name: 'Rock Night' })
    .getByRole('link', { name: 'Rock Night' })
    .click();
  await expect(page.getByText('48 seats left').first()).toBeVisible();
  await page.getByRole('button', { name: 'Book Rock Night' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Rock Night' });
  await dialog.getByRole('button', { name: 'More tickets' }).click();
  await expect(dialog.getByRole('button', { name: 'Book 2 tickets' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Book 2 tickets' }).click();

  const confirmed = page.getByRole('dialog', { name: 'Booking confirmed' });
  await expect(confirmed.getByText('2 tickets for Rock Night · ₹1,000')).toBeVisible();
  await confirmed.getByRole('button', { name: 'View my bookings' }).click();

  // My bookings shows it, confirmed, with what was paid.
  await expect(page).toHaveURL(/\/bookings$/);
  const bookings = page.getByRole('list', { name: 'Bookings' });
  const card = bookings.getByRole('listitem').filter({ hasText: 'Rock Night' });
  await expect(card.getByText('Confirmed')).toBeVisible();
  await expect(card.getByText(/^2 tickets · ₹1,000 · booked \d{1,2} \w{3}$/)).toBeVisible();
  await expectNoA11yViolations(page);

  // The seats are gone from the event page and from the list.
  await card.getByRole('link', { name: 'Rock Night' }).click();
  await expect(page.getByText('46 seats left').first()).toBeVisible();
  await seatsOnList(page, '46 seats left');

  // Cancel: warning first, then the card turns Cancelled.
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'Cancel booking for Rock Night' }).click();
  const warning = page.getByRole('dialog', { name: 'Cancel this booking?' });
  await expect(warning).toBeVisible();
  await expectNoA11yViolations(page);
  await warning.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByText('Booking cancelled')).toBeVisible();
  await expect(card.getByText(/^Cancelled on \d{1,2} \w{3}$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel booking for Rock Night' })).toHaveCount(0);

  // It moves to the Cancelled tab, and the seats are back.
  await page.getByRole('tab', { name: 'Cancelled' }).click();
  await expect(page).toHaveURL(/\/bookings\?tab=cancelled$/);
  await expect(card).toBeVisible();
  await seatsOnList(page, '48 seats left');
});

test('closing the cancel warning keeps the booking', async ({ page }) => {
  await logIn(page, USER);
  await page.goto('/events');
  await page.getByRole('button', { name: 'Book Jazz Evening' }).click();
  await page
    .getByRole('dialog', { name: 'Jazz Evening' })
    .getByRole('button', { name: 'Book 1 ticket' })
    .click();
  await page
    .getByRole('dialog', { name: 'Booking confirmed' })
    .getByRole('button', { name: 'View my bookings' })
    .click();

  await page.getByRole('button', { name: 'Cancel booking for Jazz Evening' }).click();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  const card = page.getByRole('listitem').filter({ hasText: 'Jazz Evening' });
  await expect(card.getByText('Confirmed')).toBeVisible();
});
