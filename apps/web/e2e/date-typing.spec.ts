import { expect, test, type Page } from '@playwright/test';

import { ADMIN } from './support/accounts';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// Key by key, as a person does. A real date box reports a date as soon as the
// year has one digit (0002, then 0020, 0202, 2027); jsdom can't show this.
const typeDate = (page: Page, label: 'From' | 'To', keys: string) =>
  page.getByLabel(label, { exact: true }).pressSequentially(keys, { delay: 100 });

for (const { name, path, asAdmin } of [
  { name: 'the events page', path: '/events', asAdmin: false },
  { name: 'Manage events', path: '/admin/events', asAdmin: true },
]) {
  test(`From and To can be typed from the keyboard on ${name}`, async ({ page }) => {
    if (asAdmin) await logIn(page, ADMIN);
    await page.goto(path);
    const from = page.getByLabel('From', { exact: true });
    const to = page.getByLabel('To', { exact: true });

    await typeDate(page, 'From', '04012027');
    await expect(from).toHaveValue('2027-04-01');
    await expect(page).toHaveURL(`${path}?from=2027-04-01`);

    await typeDate(page, 'To', '04302027');
    await expect(to).toHaveValue('2027-04-30');
    await expect(page).toHaveURL(`${path}?from=2027-04-01&to=2027-04-30`);

    // One history entry for each date, not one for each key.
    await page.goBack();
    await expect(page).toHaveURL(`${path}?from=2027-04-01`);
    await page.goBack();
    await expect(page).toHaveURL(path);
  });
}

test('a date picked from the calendar applies at once', async ({ page }) => {
  await page.goto('/events?from=2027-04-01');
  const from = page.getByLabel('From', { exact: true });
  await expect(from).toHaveValue('2027-04-01');

  // Past month, day and year is the calendar button. Open it, move one day on.
  await from.focus();
  for (const key of ['Tab', 'Tab', 'Tab', 'Enter']) await page.keyboard.press(key);
  // The calendar is the browser's own, not part of the page: `:open` is how
  // the date box says it is showing.
  await expect.poll(() => from.evaluate((box) => box.matches(':open'))).toBe(true);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/events?from=2027-04-02');
  await expect(from).toHaveValue('2027-04-02');
});

for (const { chip, when } of [
  { chip: 'Today', when: 'today' },
  { chip: 'This weekend', when: 'weekend' },
]) {
  test(`${chip} stays on until the typed date is whole`, async ({ page }) => {
    await page.goto(`/events?when=${when}`);
    const pressed = page.getByRole('button', { name: chip });

    await typeDate(page, 'From', '040120'); // the year so far: 20
    await expect(page).toHaveURL(`/events?when=${when}`);
    await expect(pressed).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.type('27', { delay: 100 });
    await expect(page).toHaveURL('/events?from=2027-04-01');
    await expect(pressed).toHaveAttribute('aria-pressed', 'false');
  });
}
