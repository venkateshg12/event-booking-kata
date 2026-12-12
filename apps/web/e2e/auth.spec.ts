import { expect, test } from '@playwright/test';

import { USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { linkFromEmail } from './support/mail';
import { logIn } from './support/ui';

test.beforeAll(resetData);

const NEWBIE = { name: 'Nina Newbie', email: 'nina@example.com', password: 'nina-secret-123' };

test('register, activate from the email, and be logged in; login is refused before that', async ({
  page,
}) => {
  await page.goto('/register');
  await expectNoA11yViolations(page);
  await page.getByLabel('Name').fill(NEWBIE.name);
  await page.getByLabel('Email').fill(NEWBIE.email);
  await page.getByLabel('Password', { exact: true }).fill(NEWBIE.password);
  await page.getByLabel('Confirm password').fill(NEWBIE.password);
  await page.getByRole('button', { name: 'Create account' }).click();

  const popup = page.getByRole('dialog', { name: 'Check your email' });
  await expect(popup).toBeVisible();
  await popup.getByRole('button', { name: 'Go to login' }).click();
  await expect(page).toHaveURL(/\/login/);

  // Not activated yet: the API says so, and the page asks them to activate.
  await page.getByLabel('Email').fill(NEWBIE.email);
  await page.getByLabel('Password', { exact: true }).fill(NEWBIE.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('dialog', { name: 'Activate your account' })).toBeVisible();
  await page.keyboard.press('Escape');

  // The link in the email logs them in.
  await page.goto(await linkFromEmail(NEWBIE.email));
  await expect(page.getByText('Account activated')).toBeVisible();
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole('button', { name: `Account menu for ${NEWBIE.name}` })).toBeVisible();

  // The link works once.
  await page.getByRole('button', { name: `Account menu for ${NEWBIE.name}` }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await page.goto(await linkFromEmail(NEWBIE.email));
  await expect(page.getByRole('dialog', { name: 'Link expired' })).toBeVisible();
});

test('a wrong password says so and does not log in', async ({ page }) => {
  await page.goto('/login');
  await expectNoA11yViolations(page);
  await page.getByLabel('Email').fill(USER.email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Log in' }).click();

  // A wrong password is one line above the button, not a popup (DESIGN §5.2).
  await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
});

test('login, then logout returns to the guest view', async ({ page }) => {
  await logIn(page, USER);
  await expect(page.getByRole('link', { name: 'My bookings' }).first()).toBeVisible();

  await page.getByRole('button', { name: `Account menu for ${USER.name}` }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();

  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign up' })).toBeVisible();

  // The session is really gone: a login-only page sends them to login again.
  await page.goto('/bookings');
  await expect(page).toHaveURL(/\/login\?redirect=/);
});

test('forgot password shows the same "Check your email" popup', async ({ page }) => {
  await page.goto('/forgot-password');
  await expectNoA11yViolations(page);
  await page.getByLabel('Email').fill(USER.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();

  await expect(page.getByRole('dialog', { name: 'Check your email' })).toBeVisible();
});
