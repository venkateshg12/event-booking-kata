import { expect, test, type Browser } from '@playwright/test';

import { ADMIN, USER } from './support/accounts';
import { expectNoA11yViolations } from './support/a11y';
import { resetData } from './support/data';
import { logIn } from './support/ui';

test.beforeAll(resetData);

// City Marathon is seeded with 6 seats, and one booking may take up to 7.
const SEATS = 6;

// A person of their own (separate cookies), with the booking dialog open and
// every seat that is left chosen.
async function readyToBookThemAll(
  browser: Browser,
  account: typeof USER,
  viewport: { width: number; height: number },
) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await logIn(page, account);
  await page.goto('/events');
  await page.getByRole('button', { name: 'Book City Marathon' }).click();
  const dialog = page.getByRole('dialog', { name: 'City Marathon' });
  await expect(dialog.getByText(`Only ${SEATS} seats left`)).toBeVisible();
  for (let tickets = 1; tickets < SEATS; tickets++)
    await dialog.getByRole('button', { name: 'More tickets' }).click();
  await expect(dialog.getByRole('button', { name: 'More tickets' })).toBeDisabled();
  return page;
}

test('two people book the last seats at once: one gets them, the other "Could not book"', async ({
  browser,
}) => {
  const pages = [
    await readyToBookThemAll(browser, USER, { width: 1280, height: 800 }),
    await readyToBookThemAll(browser, ADMIN, { width: 375, height: 812 }),
  ];

  // Neither request is let go until both are waiting, so the server gets them
  // together, as when two people press Book in the same moment.
  let waiting = 0;
  let release!: () => void;
  const bothWaiting = new Promise<void>((resolve) => (release = resolve));
  for (const page of pages) {
    await page.route(/\/api\/events\/[^/]+\/book$/, async (route) => {
      if (route.request().method() === 'POST') {
        if (++waiting === pages.length) release();
        await bothWaiting;
      }
      await route.continue();
    });
  }

  await Promise.all(
    pages.map((page) => page.getByRole('button', { name: 'Book for free' }).click()),
  );

  // Either of them may be first: what matters is that exactly one is.
  const results = pages.map((page) =>
    page.getByRole('dialog', { name: /^(Booking confirmed|Could not book)$/ }),
  );
  for (const result of results) await expect(result).toBeVisible();
  const titles = await Promise.all(
    results.map((result) => result.getByRole('heading').innerText()),
  );
  expect(titles.toSorted()).toEqual(['Booking confirmed', 'Could not book']);
  const winner = titles.indexOf('Booking confirmed');
  const [won, lost] = [pages[winner]!, pages[1 - winner]!];

  await expect(results[winner]!).toContainText(`${SEATS} tickets for City Marathon · Free`);
  await expect(results[1 - winner]!).toContainText('Not enough seats left');
  for (const page of pages) await expectNoA11yViolations(page);

  // The one who missed out sees what is really there now.
  await lost.getByRole('button', { name: 'OK' }).click();
  const card = lost.getByRole('article', { name: 'City Marathon' });
  const book = card.getByRole('button', { name: 'Book City Marathon, Sold out', exact: true });
  await expect(book).toBeDisabled();
  await expect(book).toHaveText('Sold out');

  // Only the winner has a booking.
  await won.goto('/bookings');
  await expect(won.getByText(new RegExp(`^${SEATS} tickets · Free · booked`))).toBeVisible();
  await lost.goto('/bookings');
  await expect(lost.getByRole('link', { name: 'Browse events' })).toBeVisible();

  for (const page of pages) await page.context().close();
});
