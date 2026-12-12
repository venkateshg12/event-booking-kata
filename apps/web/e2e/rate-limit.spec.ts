import { expect, test } from '@playwright/test';

import { expectNoA11yViolations } from './support/a11y';

// The end-to-end API keeps the real login limit (5 per 15 minutes for one IP
// and email) and loosens every other one, so the other specs never hit a
// limit by accident. The email is new on every run: an unknown email gets
// the same "Invalid email or password" as a wrong password, and its counter
// can't be left over from an earlier run.
test('the 6th wrong password in a row says to wait, under the form', async ({ page }) => {
  const email = `guesser-${Date.now()}@example.com`;
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  const password = page.getByLabel('Password', { exact: true });
  const submit = page.getByRole('button', { name: 'Log in' });

  for (let attempt = 1; attempt <= 5; attempt++) {
    await password.fill(`guess-${attempt}`);
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(submit).toBeEnabled();
  }

  await password.fill('guess-6');
  await submit.click();

  await expect(page.getByRole('alert')).toHaveText(
    /^Too many attempts\. Try again in \d+ minutes?\.$/,
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/login$/);
  await expectNoA11yViolations(page);
});
