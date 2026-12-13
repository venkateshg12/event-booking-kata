import { expect, test, type Locator, type Page } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { futureLocalDateTime, logIn } from './support/ui';

test.beforeAll(resetData);

const table = (page: Page) => page.getByRole('table', { name: 'Events' });
const row = (page: Page, name: string): Locator =>
  table(page).getByRole('row').filter({ hasText: name });

async function openMenu(page: Page, name: string, item: 'Edit' | 'Add seats' | 'Delete') {
  await row(page, name)
    .getByRole('button', { name: `Actions for ${name}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('a normal user cannot open the admin page, and has no link to it', async ({ page }) => {
  await logIn(page, USER);
  await expect(page.getByRole('link', { name: 'Manage events' })).toHaveCount(0);

  await page.goto('/admin/events');

  await expect(page.getByRole('heading', { level: 1, name: 'Admins only' })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/events$/);
  await expect(page.getByRole('heading', { name: 'Manage events' })).toHaveCount(0);
});

test('a guest who opens the admin page is sent to login', async ({ page }) => {
  await page.goto('/admin/events');

  await expect(page).toHaveURL(/\/login\?redirect=%2Fadmin%2Fevents/);
});

test('an admin creates, edits, adds seats to and deletes an event', async ({ page }) => {
  await logIn(page, ADMIN);
  await page.getByRole('link', { name: 'Manage events' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Manage events' })).toBeVisible();

  // The seeded events, with seats in colour.
  await expect(row(page, 'Rock Night').getByText('ROCK-E2E')).toBeVisible();
  await expect(row(page, 'City Marathon').getByText('6', { exact: true })).toHaveClass(
    /text-amber-700/,
  );
  // The sixth cell is Seats: Hamlet has sold 0 too.
  await expect(row(page, 'Hamlet').getByRole('cell').nth(5).getByText('0')).toHaveClass(
    /text-red-600/,
  );
  await expectNoA11yViolations(page);

  // Create. The code is shown in capitals as it is typed; the price is in rupees.
  await page.getByRole('button', { name: 'New event' }).click();
  const form = page.getByRole('dialog', { name: 'New event' });
  await form.getByLabel('Code').fill('gala-e2e');
  await expect(form.getByLabel('Code')).toHaveValue('GALA-E2E');
  await form.getByLabel('Name').fill('E2E Gala');
  await form.getByLabel('Venue').fill('Town Hall');
  await form.getByLabel('Category').selectOption('conference');
  await form.getByLabel('Starts').fill(futureLocalDateTime());
  await form.getByLabel('Price (₹)').fill('1250.50');
  await form.getByLabel('Seats').fill('40');
  await expectNoA11yViolations(page);
  await form.getByRole('button', { name: 'Create event' }).click();

  await expect(page.getByText('Event saved')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(row(page, 'E2E Gala').getByText('GALA-E2E')).toBeVisible();
  await expect(row(page, 'E2E Gala').getByText('₹1,250.50')).toBeVisible();
  await expect(row(page, 'E2E Gala').getByText('Conference')).toBeVisible();
  await expect(row(page, 'E2E Gala').getByText('40', { exact: true })).toBeVisible();

  // A used code is refused under the Code field.
  await page.getByRole('button', { name: 'New event' }).click();
  const again = page.getByRole('dialog', { name: 'New event' });
  await again.getByLabel('Code').fill('rock-e2e');
  await again.getByLabel('Name').fill('Copy');
  await again.getByLabel('Venue').fill('Somewhere');
  await again.getByLabel('Starts').fill(futureLocalDateTime());
  await again.getByLabel('Price (₹)').fill('0');
  await again.getByLabel('Seats').fill('5');
  await again.getByRole('button', { name: 'Create event' }).click();
  await expect(again.getByLabel('Code')).toHaveAccessibleDescription(/Event code is already used/);
  await again.getByRole('button', { name: 'Cancel' }).click();

  // Everyone can see it now.
  await page.goto('/events?name=gala');
  await expect(page.getByRole('article', { name: 'E2E Gala' })).toBeVisible();
  await page.goto('/admin/events');

  // Edit: no Seats field, seats stay as they were.
  await openMenu(page, 'E2E Gala', 'Edit');
  const edit = page.getByRole('dialog', { name: 'Edit event' });
  await expect(edit.getByLabel('Seats')).toHaveCount(0);
  await expect(edit.getByLabel('Price (₹)')).toHaveValue('1250.50');
  await edit.getByLabel('Name').fill('E2E Gala Night');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Event saved')).toBeVisible();
  await expect(row(page, 'E2E Gala Night').getByText('40', { exact: true })).toBeVisible();

  // Add seats.
  await openMenu(page, 'E2E Gala Night', 'Add seats');
  const seats = page.getByRole('dialog', { name: 'Add seats to E2E Gala Night' });
  await seats.getByLabel('Seats to add').fill('25');
  await expect(seats.getByText('Now 40, after: 65')).toBeVisible();
  await expectNoA11yViolations(page);
  await seats.getByRole('button', { name: 'Add seats' }).click();
  await expect(page.getByText('Seats added')).toBeVisible();
  await expect(row(page, 'E2E Gala Night').getByText('65', { exact: true })).toBeVisible();

  // Delete: warning first.
  await openMenu(page, 'E2E Gala Night', 'Delete');
  const warning = page.getByRole('dialog', { name: 'Delete E2E Gala Night?' });
  await expect(
    warning.getByText('Its confirmed bookings will be cancelled. This cannot be undone.'),
  ).toBeVisible();
  await warning.getByRole('button', { name: 'Yes, delete it' }).click();
  await expect(page.getByText('Event deleted')).toBeVisible();
  await expect(row(page, 'E2E Gala Night')).toHaveCount(0);

  // Gone for everyone.
  await page.goto('/events?name=gala');
  await expect(page.getByRole('heading', { name: 'No events match your filters' })).toBeVisible();
});

test('deleting an event cancels the bookings made on it', async ({ page }) => {
  await logIn(page, USER);
  await page.goto('/events');
  await page.getByRole('button', { name: 'Book Tech Summit' }).click();
  await page
    .getByRole('dialog', { name: 'Tech Summit' })
    .getByRole('button', { name: 'Book 1 ticket' })
    .click();
  await page
    .getByRole('dialog', { name: 'Booking confirmed' })
    .getByRole('button', { name: 'View my bookings' })
    .click();
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Tech Summit' }).getByText('Confirmed'),
  ).toBeVisible();

  const admin = await page
    .context()
    .browser()!
    .newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
  const adminPage = await admin.newPage();
  await logIn(adminPage, ADMIN);
  await adminPage.goto('/admin/events');
  await openMenu(adminPage, 'Tech Summit', 'Delete');
  await adminPage
    .getByRole('dialog', { name: 'Delete Tech Summit?' })
    .getByRole('button', { name: 'Yes, delete it' })
    .click();
  await expect(adminPage.getByText('Event deleted')).toBeVisible();
  await admin.close();

  await page.reload();
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: 'Tech Summit' })
      .getByText(/^Cancelled on /),
  ).toBeVisible();
});
