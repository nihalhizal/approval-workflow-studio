import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Keyboard use, on the desktop project (phones rarely have a keyboard): a
 * whole task without a mouse, and a visible focus indicator on every stop.
 */
test.skip(({ isMobile }) => isMobile, 'Keyboard checks run on the desktop project');

/** Presses Tab until the focused element has this accessible role and name. */
async function tabTo(
  page: Page,
  role: 'link' | 'button' | 'textbox',
  name: string | RegExp,
  key: 'Tab' | 'Shift+Tab' = 'Tab',
) {
  const target = page.getByRole(role, { name });
  for (let presses = 0; presses < 60; presses += 1) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement).catch(() => false)) {
      return;
    }
  }
  throw new Error(`Tab never reached ${role} "${String(name)}"`);
}

test('an author switches persona and submits a draft with the keyboard only', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('approval-studio.persona', 'u-leo');
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible();

  // The first Tab stop is the skip link, and it works.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();

  // Switch persona through the menu with arrow keys.
  await tabTo(page, 'button', /switch demo user/i, 'Shift+Tab');
  await page.keyboard.press('Enter');
  const ada = page.getByRole('menuitemradio', { name: /Ada Okafor/ });
  await expect(page.getByRole('menu')).toBeVisible();
  for (
    let presses = 0;
    presses < 10 && !(await ada.evaluate((el) => el === document.activeElement));
    presses += 1
  ) {
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /acting as ada okafor/i })).toBeFocused();

  // Open the task from the inbox and submit it.
  await tabTo(page, 'link', 'Travel Booking Guideline');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Travel Booking Guideline' }),
  ).toBeFocused();
  await tabTo(page, 'button', 'Submit for review');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Submit for review' });
  await expect(dialog.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('Ready for a look.');
  // Focus is trapped in the dialog: Tab cycles through its controls only.
  for (let presses = 0; presses < 6; presses += 1) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }
  await tabTo(page, 'button', 'Submit for review');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Travel Booking Guideline' }),
  ).toBeFocused();
  await expect(
    page.getByRole('region', { name: 'Next step' }).getByRole('button', { name: 'Withdraw' }),
  ).toBeVisible();
});

const PAGES: { path: string; as: string }[] = [
  { path: '/', as: 'u-ada' },
  { path: '/documents', as: 'u-ada' },
  { path: '/documents/doc-0013/edit', as: 'u-ada' },
  { path: '/documents/doc-0002', as: 'u-elif' },
  { path: '/people', as: 'u-elif' },
  { path: '/audit', as: 'u-elif' },
];

for (const { path, as } of PAGES) {
  test(`every Tab stop on ${path} has a visible focus indicator`, async ({ page }) => {
    await page.addInitScript((id) => {
      localStorage.setItem('approval-studio.persona', id);
    }, as);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[aria-busy="true"], .animate-pulse')).toHaveCount(0);

    const problems: string[] = [];
    const seen = new Set<string>();
    for (let presses = 0; presses < 120; presses += 1) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement;
        if (!(element instanceof HTMLElement) || element === document.body) return null;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const outlined = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
        const shadowed = style.boxShadow !== 'none';
        const label = `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40)}"`;
        return {
          key: `${label}@${Math.round(rect.top + window.scrollY)},${Math.round(rect.left)}`,
          label,
          visibleIndicator: outlined || shadowed,
          onScreen:
            rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight,
        };
      });
      if (!stop) continue;
      // Back at a stop already seen: the whole page has been covered.
      if (seen.has(stop.key)) break;
      seen.add(stop.key);
      if (!stop.visibleIndicator) problems.push(`no focus indicator: ${stop.label}`);
      if (!stop.onScreen) problems.push(`focused but not on screen: ${stop.label}`);
    }
    expect(seen.size).toBeGreaterThan(3);
    expect(problems).toEqual([]);
  });
}
