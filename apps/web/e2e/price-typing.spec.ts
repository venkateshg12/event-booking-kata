import { expect, test, type Page } from '@playwright/test';

import { ADMIN } from './support/accounts';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// A real number box reports '' for half-typed text such as "-" or "1e", the
// same as for an empty box. jsdom can't show this.
async function openWithMaxPrice(page: Page, path: string) {
  // The test moves the clock itself, past the wait before typing is applied.
  await page.clock.install();
  await page.goto(`${path}?maxPrice=500`);
  const box = page.getByLabel('Max price');
  await expect(box).toHaveValue('500');
  await box.click();
  await page.keyboard.press('Control+A');
  return box;
}

const pause = (page: Page) => page.clock.runFor(1000);

const halfTyped = (box: ReturnType<Page['getByLabel']>) =>
  box.evaluate((input: HTMLInputElement) => input.validity.badInput);

for (const { name, path, asAdmin } of [
  { name: 'the events page', path: '/events', asAdmin: false },
  { name: 'Manage events', path: '/admin/events', asAdmin: true },
]) {
  test.describe(`a half-typed price on ${name}`, () => {
    test.beforeEach(async ({ page }) => {
      if (asAdmin) await logIn(page, ADMIN);
    });

    for (const keys of ['-', '1e', '5-']) {
      test(`${keys} leaves the working price, and the box shows it on leaving`, async ({
        page,
      }) => {
        const box = await openWithMaxPrice(page, path);

        await page.keyboard.type(keys);
        await pause(page);

        await expect(page).toHaveURL(`${path}?maxPrice=500`);
        expect(await halfTyped(box)).toBe(true); // left alone while in the box

        await box.blur();
        await expect(box).toHaveValue('500');
      });
    }

    test('with no price set, half-typed text is gone after leaving the box', async ({ page }) => {
      await page.clock.install();
      await page.goto(path);
      const box = page.getByLabel('Max price');
      await box.click();

      await page.keyboard.type('1e');
      await pause(page);
      await box.blur();

      expect(await halfTyped(box)).toBe(false);
      await expect(box).toHaveValue('');
      await expect(page).toHaveURL(path);
    });

    test('a pause in the middle of 1e3 does not stop it being typed', async ({ page }) => {
      await openWithMaxPrice(page, path);

      await page.keyboard.type('1e');
      await pause(page);
      await expect(page).toHaveURL(`${path}?maxPrice=500`);

      const asked = page.waitForRequest(/maxPrice=100000(&|$)/); // 1000 rupees, in paise
      await page.keyboard.type('3');
      await pause(page);
      await expect(page).toHaveURL(`${path}?maxPrice=1e3`);
      await asked;
    });

    test('emptying the box after half-typed text still removes the price', async ({ page }) => {
      const box = await openWithMaxPrice(page, path);

      await page.keyboard.type('-');
      await page.keyboard.press('Backspace');
      await pause(page);

      await expect(page).toHaveURL(path);
      await expect(box).toHaveValue('');
    });
  });
}
