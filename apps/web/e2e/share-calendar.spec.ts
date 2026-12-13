import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { resetData } from './support/data';

test.beforeAll(resetData);

// X3 in a real browser: what jsdom can't show is that the copied link opens the
// event, and that the menu item really downloads a file.
async function openRockNight(page: Page) {
  await page.goto('/events');
  await page
    .getByRole('article', { name: 'Rock Night' })
    .getByRole('link', { name: 'Rock Night' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
}

test('a shared link opens the same event', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Without a share sheet, as on most computers, whatever this machine has.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
  await openRockNight(page);

  await page.getByRole('button', { name: 'Share' }).click();

  await expect(page.getByText('Link copied')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(page.url());
  await page.goto('/events');
  await page.goto(link);
  await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
});

test('Download .ics saves a calendar file', async ({ page }) => {
  await openRockNight(page);
  await page.getByRole('button', { name: 'Add to calendar' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Download .ics' }).click(),
  ]);

  expect(download.suggestedFilename()).toBe('rock-night.ics');
  const file = readFileSync(await download.path(), 'utf8');
  expect(file).toContain('SUMMARY:Rock Night\r\n');
  expect(file).toMatch(/DTSTART:\d{8}T\d{6}Z\r\nDURATION:PT2H\r\n/);
});
