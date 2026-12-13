import { expect, test, type Page } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// The main pages, as a desktop and as a phone (375 px wide), each checked by axe.
const SIZES = [
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
  { name: 'phone', viewport: { width: 375, height: 812 } },
] as const;

async function openFirstEvent(page: Page) {
  await page.goto('/events');
  await page
    .getByRole('article', { name: 'Rock Night' })
    .getByRole('link', { name: 'Rock Night' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
}

for (const { name, viewport } of SIZES) {
  test.describe(`accessibility on a ${name}`, () => {
    test.use({ viewport });

    test('guest pages: events, an event, login, register, forgot password', async ({ page }) => {
      await page.goto('/events');
      await expect(page.getByRole('article', { name: 'Rock Night' })).toBeVisible();
      await expectNoA11yViolations(page);

      await openFirstEvent(page);
      await expectNoA11yViolations(page);

      for (const [path, heading] of [
        ['/login', 'Log in'],
        ['/register', 'Create your account'],
        ['/forgot-password', 'Reset your password'],
      ] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        await expectNoA11yViolations(page);
      }
    });

    test('the booking dialog and My bookings', async ({ page }) => {
      await logIn(page, USER);
      await page.goto('/events');
      await page.getByRole('button', { name: 'Book Rock Night' }).click();
      await expect(page.getByRole('dialog', { name: 'Rock Night' })).toBeVisible();
      await expectNoA11yViolations(page);
      await page
        .getByRole('dialog', { name: 'Rock Night' })
        .getByRole('button', { name: 'Book 1 ticket' })
        .click();
      await page
        .getByRole('dialog', { name: 'Booking confirmed' })
        .getByRole('button', { name: 'View my bookings' })
        .click();

      await expect(page.getByRole('list', { name: 'Bookings' })).toBeVisible();
      await expectNoA11yViolations(page);
      await page.getByRole('tab', { name: 'Past' }).click();
      await expect(page.getByRole('heading', { name: 'No past bookings' })).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test('manage events and its dialogs', async ({ page }) => {
      await logIn(page, ADMIN);
      await page.goto('/admin/events');
      await expect(page.getByRole('heading', { level: 1, name: 'Manage events' })).toBeVisible();
      await expectNoA11yViolations(page);

      await page.getByRole('button', { name: 'New event' }).click();
      await expect(page.getByRole('dialog', { name: 'New event' })).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test('profile', async ({ page }) => {
      await logIn(page, USER);
      await page.goto('/profile');
      await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
      await expectNoA11yViolations(page);
    });

    test('admin stats', async ({ page }) => {
      await logIn(page, ADMIN);
      await page.goto('/admin/stats');
      await expect(page.getByRole('table', { name: 'Stats by event' })).toBeVisible();
      await expectNoA11yViolations(page);
    });
  });
}
