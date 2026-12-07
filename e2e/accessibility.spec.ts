import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { expect, test } from './fixtures';

/**
 * Every page, as the persona who sees most of it: WCAG 2.2 AA with axe, and
 * reflow — at 320 CSS pixels (a 1280 px window zoomed to 400 %) nothing may
 * make the page scroll sideways. Wide tables scroll inside their own region.
 */
const PAGES: { path: string; heading: string | RegExp; as: string }[] = [
  { path: '/', heading: 'Inbox', as: 'u-ada' },
  { path: '/documents', heading: 'Documents', as: 'u-ada' },
  { path: '/documents/new', heading: 'New document', as: 'u-ada' },
  { path: '/documents/doc-0002', heading: 'Expense Reimbursement Procedure', as: 'u-elif' },
  { path: '/documents/doc-0013/edit', heading: /Edit/, as: 'u-ada' },
  { path: '/people', heading: 'People', as: 'u-elif' },
  { path: '/audit', heading: 'Audit log', as: 'u-elif' },
  { path: '/audit', heading: 'Audit log', as: 'u-nora' },
  { path: '/no-such-page', heading: 'Page not found', as: 'u-ada' },
];

async function open(page: Page, path: string, as: string, heading: string | RegExp) {
  await page.addInitScript((id) => {
    localStorage.setItem('approval-studio.persona', id);
  }, as);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  // Let data-driven sections finish loading before checking them.
  await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0);
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

for (const { path, heading, as } of PAGES) {
  test(`${path} as ${as} passes axe`, async ({ page }) => {
    await open(page, path, as, heading);
    await expectNoAxeViolations(page);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
}

test.describe('reflow at 320 CSS pixels', () => {
  test.skip(({ isMobile }) => isMobile, 'Covered once, on the desktop project');
  test.use({ viewport: { width: 320, height: 640 } });

  for (const { path, heading, as } of PAGES) {
    test(`${path} as ${as} does not scroll sideways`, async ({ page }) => {
      await open(page, path, as, heading);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await expectNoAxeViolations(page);
    });
  }
});

test('the page behind an open dialog does not scroll', async ({ page }) => {
  await page.goto('/documents/doc-0013');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page
    .getByRole('region', { name: 'Next step' })
    .getByRole('button', { name: 'Submit for review' })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Radix's scroll lock CSS, applied through the CSSOM so the strict CSP allows it.
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
});
