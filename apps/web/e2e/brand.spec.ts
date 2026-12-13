import { expect, test, type Page } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

test('the tab is called Seatwise, and an event page adds the event name', async ({ page }) => {
  await page.goto('/events');
  await expect(page).toHaveTitle('Seatwise');

  await page.getByRole('link', { name: 'Rock Night' }).click();
  await expect(page).toHaveTitle('Rock Night · Seatwise');

  await page.getByRole('link', { name: 'Seatwise' }).click();
  await expect(page).toHaveTitle('Seatwise');
});

test('the logo is the favicon', async ({ page }) => {
  await page.goto('/events');

  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
  const logo = await page.request.get('/favicon.svg');
  expect(logo.headers()['content-type']).toContain('image/svg+xml');
  expect(await logo.text()).toContain('fill="#4f46e5"');
});

// Nothing in the top bar may be cut off or push the page sideways.
async function expectTopBarToFit(page: Page) {
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('link', { name: 'Seatwise' })).toBeVisible();
  const outside = await banner.locator('a, button').evaluateAll((controls) =>
    controls
      .map((control) => ({ control, box: control.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.left < 0 || box.right > 320))
      .map(({ control }) => control.textContent || control.getAttribute('aria-label')),
  );
  expect(outside).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
}

test.describe('at 320 px', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('the top bar fits for a guest', async ({ page }) => {
    await page.goto('/events');

    await expect(page.getByRole('banner').getByRole('link', { name: 'Sign up' })).toBeVisible();
    await expectTopBarToFit(page);
  });

  for (const account of [USER, ADMIN]) {
    test(`the top bar fits for ${account.name}`, async ({ page }) => {
      await logIn(page, account);
      await page.goto('/events');

      await expect(page.getByRole('button', { name: /account menu/i })).toBeVisible();
      await expectTopBarToFit(page);
    });
  }
});
