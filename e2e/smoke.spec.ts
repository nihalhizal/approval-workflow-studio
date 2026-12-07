import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('inbox loads for the default persona and is accessible', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Inbox · Approval Workflow Studio');
  const tasks = page.getByRole('region', { name: /needs your action/i });
  await expect(tasks.getByRole('link', { name: 'Travel Booking Guideline' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('switching persona changes what the inbox shows', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /switch demo user/i }).click();
  await page.getByRole('menuitemradio', { name: /Priya Nair/ }).click();

  const tasks = page.getByRole('region', { name: /needs your action/i });
  await expect(tasks.getByText('Ready to publish').first()).toBeVisible();
  await expect(tasks.getByRole('link', { name: 'Incident Response Runbook' })).toBeVisible();

  // The choice survives a reload.
  await page.reload();
  await expect(page.getByRole('button', { name: /acting as priya nair/i })).toBeVisible();
});

test('a document opens from the inbox, with focus on its heading', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Travel Booking Guideline' }).click();

  const heading = page.getByRole('heading', { level: 1, name: 'Travel Booking Guideline' });
  await expect(heading).toBeFocused();
  await expect(page).toHaveURL(/\/documents\/doc-\d{4}$/);
  await expectNoAxeViolations(page);
});

test('the reset dialog traps focus and is accessible', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /reset demo data/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset demo data?' });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /reset demo data/i })).toBeFocused();
});

test('each browser context gets its own workspace cookie', async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const [resA, resB] = await Promise.all([
    a.request.get('/api/session'),
    b.request.get('/api/session'),
  ]);
  const [sessionA, sessionB] = (await Promise.all([resA.json(), resB.json()])) as {
    workspaceId: string;
  }[];
  expect(sessionA?.workspaceId).not.toBe(sessionB?.workspaceId);
  await Promise.all([a.close(), b.close()]);
});

test('responses carry the security headers', async ({ request }) => {
  const res = await request.get('/');

  expect(res.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
});

test('unknown API routes answer with JSON, not the app shell', async ({ request }) => {
  const res = await request.get('/api/does-not-exist');

  expect(res.status()).toBe(404);
  expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
});
