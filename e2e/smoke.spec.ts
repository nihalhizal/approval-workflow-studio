import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('home page loads, reaches the API and has no accessibility violations', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Approval Workflow Studio');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kestrel Works content studio');
  await expect(page.getByRole('status')).toHaveText('Connected');

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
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
