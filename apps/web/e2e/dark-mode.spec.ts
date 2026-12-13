import { expect, test, type Page } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { expectNoA11yViolations, WHILE_A_MENU_IS_OPEN } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

const html = (page: Page) => page.locator('html');
const startIn = (page: Page, theme: 'light' | 'dark' | 'system') =>
  page.addInitScript((value) => localStorage.setItem('theme', value), theme);

// Nothing of any size may stay light in the dark theme. Text contrast is axe's
// job; this finds what axe accepts: a white card with dark text on it.
async function expectNoLightSurfaces(page: Page) {
  const light = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext('2d', { willReadFrequently: true })!;
    const isLight = (colour: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = colour; // the browser reads any CSS colour, oklch too
      paint.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = paint.getImageData(0, 0, 1, 1).data;
      return alpha! > 127 && (0.2126 * red! + 0.7152 * green! + 0.0722 * blue!) / 255 > 0.6;
    };
    return [...document.querySelectorAll('body, body *')]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width * box.height > 2000 && isLight(getComputedStyle(element).backgroundColor);
      })
      .map((element) => `${element.tagName.toLowerCase()} ${element.className}`.slice(0, 120));
  });
  expect(light, `Light surfaces in the dark theme on ${page.url()}`).toEqual([]);
}

test('Dark is remembered, and the page is dark before the app has loaded', async ({ page }) => {
  await page.goto('/events');
  await page.getByRole('button', { name: 'Change theme' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(html(page)).toHaveClass(/\bdark\b/);

  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
  // Native controls (date pickers, scrollbars) go dark too.
  await expect(html(page)).toHaveCSS('color-scheme', 'dark');

  // With the app's own files blocked, so nothing of React ever runs: no white flash.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload();
  await expect(html(page)).toHaveClass(/\bdark\b/);
});

test('System follows the device', async ({ page }) => {
  await startIn(page, 'system');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/events');
  await expect(html(page)).toHaveClass(/\bdark\b/);

  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html(page)).not.toHaveClass(/\bdark\b/);
});

// axe in both themes. The pages themselves are checked in light by
// accessibility.spec.ts; here the new controls are checked in both.
for (const theme of ['light', 'dark'] as const) {
  test(`the theme menu, Share and Add to calendar pass axe in ${theme}`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });
    await startIn(page, theme);
    const check = async (skipRules?: string[]) => {
      await expectNoA11yViolations(page, skipRules);
      if (theme === 'dark') await expectNoLightSurfaces(page);
    };

    await page.goto('/events');
    await page.getByRole('button', { name: 'Change theme' }).click();
    await expect(page.getByRole('menuitemradio', { name: 'System' })).toBeVisible();
    await check(WHILE_A_MENU_IS_OPEN);
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: 'Rock Night' }).click();
    await page.getByRole('button', { name: 'Add to calendar' }).click();
    await expect(page.getByRole('menuitem', { name: 'Download .ics' })).toBeVisible();
    await check(WHILE_A_MENU_IS_OPEN);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByText('Link copied')).toBeVisible();
    await check();
  });
}

const SIZES = [
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
  { name: 'phone', viewport: { width: 375, height: 812 } },
] as const;

// The same walk in both themes, so neither one is left unchecked.
for (const theme of ['light', 'dark'] as const) {
  for (const { name, viewport } of SIZES) {
    test.describe(`the ${theme} theme on a ${name}`, () => {
      test.use({ viewport });
      test.beforeEach(({ page }) => startIn(page, theme));

      const check = async (page: Page, skipRules?: string[]) => {
        if (theme === 'dark') await expect(html(page)).toHaveClass(/\bdark\b/);
        else await expect(html(page)).not.toHaveClass(/\bdark\b/);
        await expectNoA11yViolations(page, skipRules);
        if (theme === 'dark') await expectNoLightSurfaces(page);
      };

      test('guest pages: events, an event, the auth pages, not found', async ({ page }) => {
        await page.goto('/events');
        await expect(page.getByRole('article', { name: 'Rock Night' })).toBeVisible();
        await check(page);
        await page.goto('/events?name=no-such-event');
        await expect(
          page.getByRole('heading', { name: 'No events match your filters' }),
        ).toBeVisible();
        await check(page);

        await page.goto('/events');
        await page.getByRole('link', { name: 'Rock Night' }).click();
        await expect(page.getByRole('heading', { level: 1, name: 'Rock Night' })).toBeVisible();
        await check(page);

        for (const [path, heading] of [
          ['/login', 'Log in'],
          ['/register', 'Create your account'],
          ['/forgot-password', 'Reset your password'],
          ['/no-such-page', "This page doesn't exist"],
        ] as const) {
          await page.goto(path);
          await expect(page.getByRole('heading', { name: heading })).toBeVisible();
          await check(page);
        }

        // Errors under the fields.
        await page.goto('/login');
        await page.getByRole('button', { name: 'Log in' }).click();
        await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
        await check(page);
      });

      test('booking, My bookings, its popups and the menus', async ({ page }) => {
        await logIn(page, USER);
        await page.goto('/events');
        await page.getByRole('button', { name: 'Book Rock Night' }).click();
        const dialog = page.getByRole('dialog', { name: 'Rock Night' });
        await expect(dialog).toBeVisible();
        await check(page);
        await dialog.getByRole('button', { name: 'Book 1 ticket' }).click();
        const confirmed = page.getByRole('dialog', { name: 'Booking confirmed' });
        await expect(confirmed).toBeVisible();
        await check(page);
        await confirmed.getByRole('button', { name: 'View my bookings' }).click();
        await expect(page.getByRole('list', { name: 'Bookings' })).toBeVisible();
        await check(page);

        await page.getByRole('button', { name: 'Cancel booking for Rock Night' }).first().click();
        const warning = page.getByRole('dialog', { name: 'Cancel this booking?' });
        await expect(warning).toBeVisible();
        await check(page);
        await warning.getByRole('button', { name: 'Yes, cancel it' }).click();
        await expect(page.getByText('Booking cancelled')).toBeVisible();
        await check(page);

        await page.getByRole('button', { name: /^Account menu for / }).click();
        await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeVisible();
        await check(page, WHILE_A_MENU_IS_OPEN);
        await page.keyboard.press('Escape');

        await page.goto('/admin/events');
        await expect(page.getByRole('heading', { level: 1, name: 'Admins only' })).toBeVisible();
        await check(page);

        if (name === 'phone') {
          await page.getByRole('button', { name: 'Open menu' }).click();
          await expect(page.getByRole('navigation', { name: 'Phone menu' })).toBeVisible();
          await check(page);
        }
      });

      test('manage events and its dialogs', async ({ page }) => {
        await logIn(page, ADMIN);
        await page.goto('/admin/events');
        await expect(page.getByRole('heading', { level: 1, name: 'Manage events' })).toBeVisible();
        // A table on a desktop, cards on a phone: this button is in both.
        await expect(page.getByRole('button', { name: 'Actions for Rock Night' })).toBeVisible();
        await check(page);

        await page.getByRole('button', { name: 'New event' }).click();
        await expect(page.getByRole('dialog', { name: 'New event' })).toBeVisible();
        await check(page);
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'Actions for Rock Night' }).click();
        await page.getByRole('menuitem', { name: 'Delete' }).click();
        await expect(page.getByRole('dialog', { name: 'Delete Rock Night?' })).toBeVisible();
        await check(page);
      });

      test('profile', async ({ page }) => {
        await logIn(page, USER);
        await page.goto('/profile');
        await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
        await check(page);
      });

      test('admin stats', async ({ page }) => {
        await logIn(page, ADMIN);
        await page.goto('/admin/stats');
        await expect(page.getByRole('table', { name: 'Stats by event' })).toBeVisible();
        await check(page);
      });
    });
  }
}
