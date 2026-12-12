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
