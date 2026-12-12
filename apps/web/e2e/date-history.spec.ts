import { expect, test } from '@playwright/test';

import { resetData } from './support/data';

test.beforeAll(resetData);

// Typing 12 over a filled month applies January at the "1", December at the "2".
test('one Back press undoes a retyped month', async ({ page }) => {
  await page.goto('/events?from=2027-04-01');
  const from = page.getByLabel('From', { exact: true });
  await expect(from).toHaveValue('2027-04-01');

  await from.pressSequentially('12', { delay: 100 });
  await expect(page).toHaveURL('/events?from=2027-12-01');
  await page.goBack();
  await expect(page).toHaveURL('/events?from=2027-04-01');
  await expect(from).toHaveValue('2027-04-01');

  // Still in the box: the next edit must add to the history, not overwrite
  // April. (Typing 12 moved on to the day, so step back to the month.)
  await page.keyboard.press('Shift+Tab');
  await expect(from).toBeFocused();
  await page.keyboard.type('06', { delay: 100 });
  await expect(page).toHaveURL('/events?from=2027-06-01');
  await page.goBack();
  await expect(page).toHaveURL('/events?from=2027-04-01');
});

test('each date picked from the calendar is its own Back step', async ({ page }) => {
  await page.goto('/events?from=2027-04-01');
  const from = page.getByLabel('From', { exact: true });
  await expect(from).toHaveValue('2027-04-01');
  const calendarOpen = () => from.evaluate((box) => box.matches(':open'));
  // Opens the calendar from its button and moves one day on, without leaving the box.
  const pickNextDay = async (date: string) => {
    await page.keyboard.press('Enter');
    await expect.poll(calendarOpen).toBe(true);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect.poll(calendarOpen).toBe(false);
    await expect(page).toHaveURL(`/events?from=${date}`);
    await expect(from).toBeFocused();
  };

  await from.focus();
  for (const key of ['Tab', 'Tab', 'Tab']) await page.keyboard.press(key); // to the button
  await pickNextDay('2027-04-02');
  await pickNextDay('2027-04-03');

  await page.goBack();
  await expect(page).toHaveURL('/events?from=2027-04-02');
  await page.goBack();
  await expect(page).toHaveURL('/events?from=2027-04-01');
});
