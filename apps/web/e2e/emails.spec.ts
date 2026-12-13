import { expect, test } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { resetData } from './support/data';
import { emailWithSubject } from './support/mail';
import { logIn } from './support/ui';

// backend/background-jobs (batch B): booking, cancelling and an admin's delete each send
// an email, from the outbox through the queue, to the e2e mail folder.
test.beforeAll(resetData);

test('booking and cancelling each send an email', async ({ page }) => {
  await logIn(page, USER);
  await page.goto('/events');
  await page.getByRole('button', { name: 'Book Jazz Evening' }).click();
  await page
    .getByRole('dialog', { name: 'Jazz Evening' })
    .getByRole('button', { name: 'Book 1 ticket' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Booking confirmed' })).toBeVisible();

  const confirmed = await emailWithSubject(USER.email, 'Booking confirmed: Jazz Evening');
  expect(confirmed.text).toContain('1 ticket');
  expect(confirmed.text).toContain('Town Hall');
  expect(confirmed.text).toContain('₹800');

  await page.goto('/bookings');
  await page.getByRole('button', { name: 'Cancel booking for Jazz Evening' }).click();
  await page
    .getByRole('dialog', { name: 'Cancel this booking?' })
    .getByRole('button', { name: 'Yes, cancel it' })
    .click();
  await expect(page.getByText('Booking cancelled')).toBeVisible();

  const cancelled = await emailWithSubject(USER.email, 'Booking cancelled: Jazz Evening');
  expect(cancelled.text).toContain('1 ticket');
});

test("an admin's delete emails the people it cancelled", async ({ page, browser }) => {
  await logIn(page, USER);
  await page.goto('/events');
  await page.getByRole('button', { name: 'Book City Marathon' }).click();
  await page
    .getByRole('dialog', { name: 'City Marathon' })
    .getByRole('button', { name: 'Book for free' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Booking confirmed' })).toBeVisible();

  const admin = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
  const adminPage = await admin.newPage();
  await logIn(adminPage, ADMIN);
  await adminPage.goto('/admin/events');
  await adminPage
    .getByRole('table', { name: 'Events' })
    .getByRole('row')
    .filter({ hasText: 'City Marathon' })
    .getByRole('button', { name: 'Actions for City Marathon' })
    .click();
  await adminPage.getByRole('menuitem', { name: 'Delete' }).click();
  await adminPage
    .getByRole('dialog', { name: 'Delete City Marathon?' })
    .getByRole('button', { name: 'Yes, delete it' })
    .click();
  await expect(adminPage.getByText('Event deleted')).toBeVisible();
  await admin.close();

  const cancelled = await emailWithSubject(USER.email, 'Event cancelled: City Marathon');
  expect(cancelled.text).toContain('1 ticket');
});
