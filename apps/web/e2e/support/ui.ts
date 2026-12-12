import { expect, type Page } from '@playwright/test';

type Account = { email: string; password: string };

// Logs in through the login page, the way a person does, and waits until the
// account menu shows.
export async function logIn(page: Page, account: Account) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: /^Account menu for / })).toBeVisible();
}

// "2099-01-15T18:30": a date-time far enough ahead to be upcoming, for a datetime-local field.
export const futureLocalDateTime = (daysAhead = 60) => {
  const date = new Date(Date.now() + daysAhead * 86_400_000);
  const part = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T18:30`;
};
