import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';

async function actAs(page: Page, name: string) {
  await page.getByRole('button', { name: /switch demo user/i }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(name) }).click();
}

test('an admin verifies the audit log and exports it', async ({ page }) => {
  await page.goto('/');
  await actAs(page, 'Elif Demir');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Audit log' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Audit log' })).toBeVisible();
  await expect(page.getByText(/^Showing 1–50 of \d+ events\.$/)).toBeVisible();
  await expectNoAxeViolations(page);

  const integrity = page.getByRole('region', { name: 'Integrity check' });
  await integrity.getByRole('button', { name: 'Verify integrity' }).click();
  await expect(integrity.getByText(/^All \d+ events verified in your browser\.$/)).toBeVisible();
  await integrity.getByRole('button', { name: 'Tamper with a local copy' }).click();
  await expect(integrity.getByText(/^Detected at event #\d+/)).toBeVisible();
  await expectNoAxeViolations(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('audit-log.csv');
});

test('an admin changes a role and the matrix explains what it allows', async ({ page }) => {
  await page.goto('/people');
  await actAs(page, 'Elif Demir');
  await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Permissions by role' })).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Edit roles of Nora Lind' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit roles of Nora Lind' });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page);
  await dialog.getByRole('checkbox', { name: 'Reviewer' }).check();
  await dialog.getByRole('button', { name: 'Save roles' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit roles of Nora Lind' })).toBeFocused();

  // Nora can now review: her inbox has documents waiting for her.
  await actAs(page, 'Nora Lind');
  await page.getByRole('link', { name: 'Inbox' }).click();
  await expect(
    page
      .getByRole('region', { name: /needs your action/i })
      .getByRole('listitem')
      .first(),
  ).toBeVisible();
});
