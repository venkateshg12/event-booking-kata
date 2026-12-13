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
