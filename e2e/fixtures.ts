import { test as base, expect, type Page } from '@playwright/test';

/**
 * Every e2e test fails if the page logs an error, throws, or breaks the
 * Content Security Policy. Such problems leave the page looking fine, so a
 * test that only checks what is visible would pass without noticing them.
 */
export const test = base.extend<{ pageProblems: string[] }>({
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
      });
      page.on('pageerror', (error) => {
        problems.push(`uncaught: ${error.message}`);
      });
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          console.error(`CSP violation: ${event.violatedDirective} (${event.blockedURI})`);
        });
      });
      await use(problems);
      expect(problems, 'the page reported problems').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Switches the demo persona through the header menu. */
export async function actAs(page: Page, name: string) {
  await page.getByRole('button', { name: /switch demo user/i }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(name) }).click();
  await expect(
    page.getByRole('button', { name: new RegExp(`acting as ${name}`, 'i') }),
  ).toBeVisible();
}
