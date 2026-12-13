import { expect, test, type Page } from '@playwright/test';

import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';

test.beforeAll(resetData);

const names = (page: Page) => page.getByRole('article').getByRole('heading');
const sortBox = (page: Page) => page.getByRole('combobox', { name: 'Sort by' });
const free = (page: Page) => page.getByRole('button', { name: 'Free', exact: true });

const DEAREST_FIRST = ['Tech Summit', 'Jazz Evening', 'Hamlet', 'Rock Night', 'City Marathon'];

test('the sort and a quick filter survive a reload', async ({ page }) => {
  await page.goto('/events');

  await sortBox(page).selectOption({ label: 'Price ↓' });
  await expect(page).toHaveURL(/\/events\?sort=price-desc$/);
  await expect(names(page)).toHaveText(DEAREST_FIRST);
  await expectNoA11yViolations(page);

  await page.reload();
  await expect(sortBox(page)).toHaveValue('price-desc');
  await expect(names(page)).toHaveText(DEAREST_FIRST);

  await free(page).click();
  await expect(names(page)).toHaveText(['City Marathon']);

  await page.reload();
  await expect(free(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sortBox(page)).toHaveValue('price-desc');
  await expect(names(page)).toHaveText(['City Marathon']);

  await free(page).click();
  await expect(names(page)).toHaveText(DEAREST_FIRST);
});

test('on a phone the sort is under More filters', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/events');
  await expect(sortBox(page)).toBeHidden();

  await page.getByRole('button', { name: 'More filters' }).click();
  await sortBox(page).selectOption({ label: 'Name' });

  await expect(names(page)).toHaveText([
    'City Marathon',
    'Hamlet',
    'Jazz Evening',
    'Rock Night',
    'Tech Summit',
  ]);
});
