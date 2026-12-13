import { expect, test, type Locator } from '@playwright/test';

import { resetData } from './support/data';

test.beforeAll(resetData);

const cursor = (target: Locator) => target.evaluate((element) => getComputedStyle(element).cursor);

// Whatever can be clicked shows the hand; Tailwind 4 gives buttons the arrow.
test('buttons, tabs, menu items and selects show the hand', async ({ page }) => {
  await page.goto('/events');

  expect(await cursor(page.getByRole('button', { name: 'Book Rock Night' }))).toBe('pointer');
  expect(await cursor(page.getByRole('button', { name: 'Concert' }))).toBe('pointer');
  expect(await cursor(page.getByRole('combobox', { name: 'Sort by' }))).toBe('pointer');
  expect(await cursor(page.getByRole('link', { name: 'Rock Night' }))).toBe('pointer');

  await page.getByRole('button', { name: 'Change theme' }).click();
  expect(await cursor(page.getByRole('menuitemradio', { name: 'Dark' }))).toBe('pointer');
});

// Focus is a thin dark line, not a thick coloured glow.
test('a focused field and button get a thin dark ring', async ({ page }) => {
  await page.goto('/events');
  const ring = (target: Locator) =>
    target.evaluate((element) => getComputedStyle(element).boxShadow);

  const search = page.getByPlaceholder('Search by name');
  await search.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  // Polled: the ring fades in.
  await expect.poll(() => ring(search)).toMatch(/oklch\(0\.21 [^)]*\) 0px 0px 0px 1px/);

  await page.getByRole('button', { name: 'Concert' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect
    .poll(() => ring(page.getByRole('button', { name: 'Concert' })))
    .toMatch(/oklch\(0\.21 [^)]*\) 0px 0px 0px 1px/);
});
