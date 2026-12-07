import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from './axe';

test('the document list filters through the URL and is accessible', async ({ page }) => {
  await page.goto('/documents');
  await expect(page.getByText('Showing 1–10 of 13 documents.')).toBeVisible();
  await expectNoAxeViolations(page);

  await page
    .getByRole('navigation', { name: 'Filter by status' })
    .getByRole('link', { name: /^in review/i })
    .click();
  await expect(page).toHaveURL(/\?status=in_review$/);
  await expect(page.getByText('Showing 1–3 of 3 documents.')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search' }).fill('visitor');
  await expect(page.getByText('Showing 1–1 of 1 document.')).toBeVisible();

  // Filters are in the URL, so a reload keeps them.
  await page.reload();
  await expect(page.getByRole('link', { name: 'Office Visitor Procedure' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search' })).toHaveValue('visitor');
});

test('an author creates a draft, then edits it', async ({ page }) => {
  await page.goto('/documents');
  await page.getByRole('link', { name: 'New document' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New document' })).toBeFocused();

  // Submitting empty shows the errors next to the fields.
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('textbox', { name: /^title/i })).toBeFocused();
  await expect(page.getByText('Choose a category.')).toBeVisible();
  await expectNoAxeViolations(page);

  await page.getByRole('textbox', { name: /^title/i }).fill('Desk Booking Guideline');
  await page.getByRole('combobox', { name: /category/i }).selectOption('guideline');
  await page
    .getByRole('textbox', { name: /^text/i })
    .fill('Book a desk a day ahead.\n\nRelease it if your plans change.');
  await page.getByRole('textbox', { name: /^tags/i }).fill('office, desks');
  await page.getByRole('button', { name: 'Save draft' }).click();

  const heading = page.getByRole('heading', { level: 1, name: 'Desk Booking Guideline' });
  await expect(heading).toBeFocused();
  await expect(page).toHaveURL(/\/documents\/doc-0015$/);

  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: /^title/i }).fill('Desk Booking Procedure');
  await page.getByRole('combobox', { name: /category/i }).selectOption('procedure');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(
    page.getByRole('heading', { level: 1, name: 'Desk Booking Procedure' }),
  ).toBeVisible();
  await expect(page.getByText('Procedure', { exact: true })).toBeVisible();
});

test('leaving the editor with unsaved changes asks first', async ({ page }) => {
  await page.goto('/documents/doc-0013/edit');
  await page.getByRole('textbox', { name: /^title/i }).fill('Unsaved title');

  await page.getByRole('link', { name: 'Documents', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page);

  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('textbox', { name: /^title/i })).toHaveValue('Unsaved title');
});
