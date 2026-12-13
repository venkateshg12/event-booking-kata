import { expect, test, type Page } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// Every reply of 400 or more, and every console error, while the page is open.
function watchFailures(page: Page) {
  const failures: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failures.push(`${response.status()} ${new URL(response.url()).pathname}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`console: ${message.text()}`);
  });
  return failures;
}

// Audit problem 20: a guest's first visit asked /api/auth/me (401) and then
// tried a refresh (401 again), and the browser showed both as errors.
test('a guest opens the events page and an event page with no failing request', async ({
  page,
}) => {
  const failures = watchFailures(page);

  await page.goto('/events');
  await expect(page.getByRole('heading', { level: 1, name: 'Upcoming events' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page
    .getByRole('link', { name: /Rock Night/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  await page.reload();
  await page.waitForLoadState('networkidle');

  expect(failures).toEqual([]);
});

test('a logged-in user reloads the page with no failing request', async ({ page }) => {
  await logIn(page, USER);
  const failures = watchFailures(page);

  await page.reload();
  await expect(page.getByRole('button', { name: /Account menu for Asha Rao/ })).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(failures).toEqual([]);
});

// Audit problem 23: a user who opens the admin page is told why, not moved.
test('a normal user who opens the admin page sees "Admins only", which passes axe', async ({
  page,
}) => {
  await logIn(page, USER);

  await page.goto('/admin/events');

  await expect(page.getByRole('heading', { level: 1, name: 'Admins only' })).toBeVisible();
  await expect(page.getByText('Manage events is only for admins.')).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('link', { name: 'Go to events' }).click();
  await expect(page).toHaveURL(/\/events$/);
});
