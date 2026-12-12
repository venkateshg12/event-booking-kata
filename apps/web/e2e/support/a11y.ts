import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// Fails with a readable list when axe finds a WCAG 2.0/2.1 A or AA problem on
// the page once it has stopped moving (open dialogs included). Half-way through
// a fade-in, text is see-through and would fail the contrast rule by mistake.
export async function expectNoA11yViolations(page: Page) {
  // Loading skeletons pulse forever, so only animations that end are waited for.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)), // cancelled
    ),
  );

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const report = violations.map(
    (violation) =>
      `${violation.id}: ${violation.help} (${violation.nodes.length} element${violation.nodes.length === 1 ? '' : 's'}: ${violation.nodes
        .slice(0, 3)
        .map((node) => `${node.target.join(' ')} → ${node.html.slice(0, 160)}`)
        .join(' | ')})`,
  );
  expect(report, `Accessibility problems on ${page.url()}`).toEqual([]);
}
