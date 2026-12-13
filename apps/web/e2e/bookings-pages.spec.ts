import { expect, test } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// P2: Load more on My bookings, also after a cancel.
test('bookings come 10 at a time', async ({ page }) => {
  await logIn(page, USER);
  const events = (await (await page.request.get('/api/events')).json()).data as {
    id: string;
    name: string;
  }[];
  const jazz = events.find((event) => event.name === 'Jazz Evening')!;
  for (let n = 1; n <= 12; n++) {
    const reply = await page.request.post(`/api/events/${jazz.id}/book`, { data: { tickets: 1 } });
    expect(reply.status()).toBe(201);
  }

  await page.goto('/bookings?tab=upcoming');
  const cards = page.getByRole('list', { name: 'Bookings' }).getByRole('listitem');
  await expect(cards).toHaveCount(10);
  await expect(page.getByText('Showing 10 of 12')).toBeVisible();
  await expectNoA11yViolations(page);

  await cards
    .first()
    .getByRole('button', { name: /^Cancel/ })
    .click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(page.getByText('Showing 10 of 11')).toBeVisible();

  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(cards).toHaveCount(11);
  await expect(page.getByText('Showing 11 of 11')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  await page.goto('/bookings');
  await expect(cards).toHaveCount(10);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(cards).toHaveCount(12);
});
