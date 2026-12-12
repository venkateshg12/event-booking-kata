import { expect, test } from '@playwright/test';

import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';

test.beforeAll(resetData);

const SEEDED = ['Rock Night', 'Jazz Evening', 'City Marathon', 'Hamlet', 'Tech Summit'];
const card = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('article', { name });

test('a guest sees the upcoming events', async ({ page }) => {
  await page.goto('/events');

  await expect(page.getByRole('heading', { level: 1, name: 'Upcoming events' })).toBeVisible();
  for (const name of SEEDED) await expect(card(page, name)).toBeVisible();
  // Seat states: few left, sold out.
  await expect(card(page, 'City Marathon').getByText('Only 6 left')).toBeVisible();
  const hamletBook = card(page, 'Hamlet').getByRole('button', {
    name: 'Book Hamlet, Sold out',
    exact: true,
  });
  await expect(hamletBook).toBeDisabled();
  await expect(hamletBook).toHaveText('Sold out');
  await expectNoA11yViolations(page);
});

test('searching by name narrows the list, and the URL and a reload keep it', async ({ page }) => {
  await page.goto('/events');

  await page.getByLabel('Search by name').fill('rock');

  await expect(page).toHaveURL(/\/events\?name=rock$/);
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(card(page, 'Rock Night')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Search by name')).toHaveValue('rock');
  await expect(page.getByRole('article')).toHaveCount(1);
});

test('a category chip and a maximum price filter the list, and Clear filters brings it back', async ({
  page,
}) => {
  await page.goto('/events');

  await page.getByRole('button', { name: 'Concert' }).click();
  await expect(page).toHaveURL(/category=concert/);
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(card(page, 'Rock Night')).toBeVisible();
  await expect(card(page, 'Jazz Evening')).toBeVisible();

  await page.getByRole('button', { name: 'All' }).click();
  await page.getByLabel('Max price').fill('600'); // rupees
  await expect(page).toHaveURL(/maxPrice=600/);
  await expect(page.getByRole('article')).toHaveCount(2); // Rock Night (₹500) and the free marathon
  await expect(card(page, 'City Marathon')).toBeVisible();
  await expect(card(page, 'Jazz Evening')).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole('article')).toHaveCount(SEEDED.length);
});

test('says so when nothing matches', async ({ page }) => {
  await page.goto('/events?name=no-such-event');

  await expect(page.getByRole('heading', { name: 'No events match your filters' })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByRole('article')).toHaveCount(SEEDED.length);
});

test('opens an event, and a shared link shows the same page to someone else', async ({
  page,
  browser,
}) => {
  await page.goto('/events?category=concert');
  await card(page, 'Rock Night').getByRole('link', { name: 'Rock Night' }).click();

  await expect(page).toHaveURL(/\/events\/[\w-]+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  await expect(page.getByText('Palace Grounds').first()).toBeVisible();
  await expect(page.getByText('48 seats left').first()).toBeVisible();
  await expectNoA11yViolations(page);

  // Someone else, with no session and no cache, opens the same two links.
  const eventUrl = page.url();
  const other = await browser.newContext({ timezoneId: 'Asia/Kolkata', locale: 'en-US' });
  const otherPage = await other.newPage();
  await otherPage.goto(eventUrl);
  await expect(otherPage.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
  await otherPage.goto('/events?category=concert'.replace(/^/, new URL(eventUrl).origin));
  await expect(otherPage.getByRole('article')).toHaveCount(2);
  await other.close();
});

test('an event that does not exist says so', async ({ page }) => {
  await page.goto('/events/no-such-event');

  await expect(page.getByRole('heading', { name: 'Event not found' })).toBeVisible();
});
