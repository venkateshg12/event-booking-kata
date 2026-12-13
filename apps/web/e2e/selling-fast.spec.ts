import { expect, test } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

const DAY_MS = 24 * 60 * 60 * 1000;

// P2: the badge appears once enough is booked, and goes when a cancel takes it back.
test('selling fast appears after enough bookings', async ({ page, browser }) => {
  // The admin makes an event of 40 seats: 70% is 28, which leaves 12.
  const office = await browser.newContext();
  const admin = await office.newPage();
  await logIn(admin, ADMIN);
  const created = await admin.request.post('/api/events', {
    data: {
      code: 'FAST-E2E',
      name: 'Indie Night',
      venue: 'Town Hall',
      category: 'concert',
      startsAt: new Date(Date.now() + 20 * DAY_MS).toISOString(),
      price: 20000,
      seatsAvailable: 40,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()).data as { id: string };
  await office.close();

  await logIn(page, USER);
  const book = async () => {
    const reply = await page.request.post(`/api/events/${id}/book`, { data: { tickets: 7 } });
    expect(reply.status()).toBe(201);
    return (await reply.json()).data.id as string;
  };
  for (let time = 1; time <= 3; time++) await book();

  await page.goto('/events');
  const card = page.getByRole('article', { name: 'Indie Night' });
  await expect(card.getByText('19 seats left')).toBeVisible();

  const last = await book();
  await page.reload();
  await expect(card.getByText('Selling fast')).toBeVisible();
  await expectNoA11yViolations(page);
  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  await page.reload();
  await expect(card.getByText('Selling fast')).toBeVisible();
  await expectNoA11yViolations(page);

  expect((await page.request.post(`/api/bookings/${last}/cancel`)).status()).toBe(200);
  await page.reload();
  await expect(card.getByText('19 seats left')).toBeVisible();
});
