import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';

async function actAs(page: Page, name: string) {
  await page.getByRole('button', { name: /switch demo user/i }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(name) }).click();
}

async function takeStep(page: Page, action: string, comment?: string) {
  await page
    .getByRole('region', { name: 'Next step' })
    .getByRole('button', { name: action })
    .click();
  const dialog = page.getByRole('dialog', { name: action });
  await expect(dialog).toBeVisible();
  if (comment) await dialog.getByRole('textbox').fill(comment);
  await dialog.getByRole('button', { name: action }).click();
  await expect(dialog).toBeHidden();
}

test('a draft goes from author to reviewer to publisher', async ({ page }) => {
  await page.goto('/documents/doc-0013');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Travel Booking Guideline' }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  // Ada, the author, submits her draft. The dialog is checked for accessibility too.
  await page
    .getByRole('region', { name: 'Next step' })
    .getByRole('button', { name: 'Submit for review' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Submit for review' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');
  await takeStep(page, 'Submit for review', 'Ready for review.');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  // Sofia, a reviewer, finds it in her inbox and approves it.
  await actAs(page, 'Sofia Marín');
  await page.getByRole('link', { name: 'Inbox' }).click();
  await page
    .getByRole('region', { name: /needs your action/i })
    .getByRole('link', { name: 'Travel Booking Guideline' })
    .click();
  await takeStep(page, 'Approve', 'Clear and complete.');

  // Priya, the publisher, publishes it.
  await actAs(page, 'Priya Nair');
  await takeStep(page, 'Publish');
  await expect(page.getByRole('region', { name: 'Next step' })).toContainText(
    'An admin can archive it',
  );

  // The whole path is in the document's activity.
  const activity = page.getByRole('region', { name: 'Activity' });
  await expect(activity.getByText('submitted it for review')).toBeVisible();
  await expect(activity.getByText('Clear and complete.')).toBeVisible();
  await expect(activity.getByText('published it')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('revisions can be compared on a document with history', async ({ page }) => {
  await page.goto('/documents?q=expense');
  await page.getByRole('link', { name: 'Expense Reimbursement Procedure' }).click();
  const compare = page.getByRole('region', { name: 'Compare revisions' });
  await expect(compare.getByText(/Revision 1 → 2: 1 field changed/)).toBeVisible();
  await compare.scrollIntoViewIfNeeded();
  await expectNoAxeViolations(page);
});
