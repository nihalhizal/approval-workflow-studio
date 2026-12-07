import type { Page } from '@playwright/test';
import { expectNoAxeViolations } from './axe';
import { actAs, expect, test } from './fixtures';

/**
 * End-to-end role flows: every workflow step, taken by the person whose role
 * allows it, and the rules that stop everyone else — in the UI and at the API.
 */

const nextStep = (page: Page) => page.getByRole('region', { name: 'Next step' });

async function takeStep(page: Page, action: string, comment?: string) {
  await nextStep(page).getByRole('button', { name: action }).click();
  const dialog = page.getByRole('dialog', { name: action });
  await expect(dialog).toBeVisible();
  if (comment) await dialog.getByRole('textbox').fill(comment);
  await dialog.getByRole('button', { name: action }).click();
  await expect(dialog).toBeHidden();
}

async function expectStatus(page: Page, status: string) {
  await expect(
    page.locator('main header, main').getByText(status, { exact: true }).first(),
  ).toBeVisible();
}

test('a document goes through changes requested, resubmission, publishing and archiving', async ({
  page,
}) => {
  // Ada's Office Visitor Procedure is waiting for review.
  await page.goto('/documents/doc-0011');
  await actAs(page, 'Sofia Marín');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Office Visitor Procedure' }),
  ).toBeVisible();

  // Sofia asks for changes; a comment is required and its error is announced on the field.
  await nextStep(page).getByRole('button', { name: 'Request changes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Request changes' });
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  const comment = dialog.getByRole('textbox', { name: /comment \(required\)/i });
  await expect(comment).toBeFocused();
  await expect(comment).toHaveAccessibleDescription(/say what needs to change/i);
  await expectNoAxeViolations(page);
  await comment.fill('Please say what happens to visitors who arrive after hours.');
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(dialog).toBeHidden();
  await expectStatus(page, 'Changes requested');

  // Ada finds it in her inbox, edits it and resubmits.
  await actAs(page, 'Ada Okafor');
  await page.getByRole('link', { name: 'Inbox' }).click();
  await page
    .getByRole('region', { name: /needs your action/i })
    .getByRole('link', { name: 'Office Visitor Procedure' })
    .click();
  await expect(
    page.getByRole('region', { name: 'Activity' }).getByText(/visitors who arrive after hours/),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Edit' }).click();
  const text = page.getByRole('textbox', { name: /^text/i });
  await text.fill(
    `${await text.inputValue()}\n\nVisitors arriving after 18:00 sign in with security.`,
  );
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Office Visitor Procedure' }),
  ).toBeVisible();
  await takeStep(page, 'Resubmit for review', 'Added the after-hours rule.');
  await expectStatus(page, 'In review');

  // Kenji, a different reviewer, approves; Priya publishes; Elif archives.
  await actAs(page, 'Kenji Mori');
  await takeStep(page, 'Approve');
  await expectStatus(page, 'Approved');
  await actAs(page, 'Priya Nair');
  await takeStep(page, 'Publish');
  await expectStatus(page, 'Published');
  await actAs(page, 'Elif Demir');
  await takeStep(page, 'Archive', 'Replaced by the new visitor system.');
  await expectStatus(page, 'Archived');
  await expect(nextStep(page).getByRole('button')).toHaveCount(0);

  // The edit is a new revision, and the comparison shows what changed.
  const compare = page.getByRole('region', { name: 'Compare revisions' });
  await expect(compare.getByText(/Revision 1 → 2: 1 field changed \(text\)/)).toBeVisible();
  await expect(compare.locator('ins').filter({ hasText: 'security' })).toBeVisible();

  // Every step is in the audit log, newest first, with who did it.
  await page.getByRole('link', { name: 'View in audit log' }).click();
  const rows = page.getByRole('region', { name: 'Audit events' }).getByRole('row');
  const expected = [
    ['Elif Demir', 'Archive: Published → Archived'],
    ['Priya Nair', 'Publish: Approved → Published'],
    ['Kenji Mori', 'Approve: In review → Approved'],
    ['Ada Okafor', 'Resubmit for review: Changes requested → In review'],
    ['Ada Okafor', 'Saved revision 2'],
    ['Sofia Marín', 'Request changes: In review → Changes requested'],
  ];
  for (const [index, [person, event]] of expected.entries()) {
    // Row 0 is the header.
    await expect(rows.nth(index + 1)).toContainText(`${person}${event}`);
  }
  await expectNoAxeViolations(page);
});

test('an author can withdraw a document from review and edit it again', async ({ page }) => {
  await page.goto('/documents/doc-0011');
  await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);
  await takeStep(page, 'Withdraw');
  await expectStatus(page, 'Draft');
  await expect(page.getByRole('link', { name: 'Edit' })).toBeVisible();
  await expect(nextStep(page).getByRole('button', { name: 'Submit for review' })).toBeVisible();
});

test('nobody reviews their own document, and the API refuses too', async ({ page }) => {
  await page.goto('/documents');
  // Tom is an author and a reviewer.
  await actAs(page, 'Tom Hale');
  await page.getByRole('link', { name: 'Open Source Contribution Guideline' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Open Source Contribution Guideline' }),
  ).toBeVisible();

  await expect(nextStep(page).getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await nextStep(page).getByText('Other steps you cannot take').click();
  await expect(
    nextStep(page).getByText(/Approve:\s*You cannot review or publish a document you wrote\./),
  ).toBeVisible();

  // Hiding the button is not the guard: the API checks the same rule.
  const id = page.url().split('/').pop() ?? '';
  const current = await page.request.get(`/api/documents/${id}`, {
    headers: { 'X-Demo-User': 'u-tom' },
  });
  const { document } = (await current.json()) as { document: { version: number } };
  const approve = await page.request.post(`/api/documents/${id}/transitions`, {
    headers: { 'X-Demo-User': 'u-tom' },
    data: { action: 'approve', expectedVersion: document.version },
  });
  expect(approve.status()).toBe(403);
  expect(await approve.json()).toMatchObject({
    error: { code: 'FORBIDDEN', reason: 'own_document' },
  });
});

test('a person without roles can read but not act', async ({ page }) => {
  await page.goto('/');
  await actAs(page, 'Nora Lind');
  await expect(page.getByText('Nothing needs your action')).toBeVisible();

  await page.getByRole('link', { name: 'Documents' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Documents' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New document' })).toHaveCount(0);
  await page.getByRole('searchbox', { name: /search/i }).fill('expense');
  await page.getByRole('link', { name: 'Expense Reimbursement Procedure' }).click();
  await expect(nextStep(page)).toContainText(
    'There is nothing for you to do on this document right now.',
  );
  await expect(page.getByRole('region', { name: 'Activity' })).toContainText('You cannot comment.');
  await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);

  // Typing the address does not get around it.
  await page.goto('/documents/new');
  await expect(page.getByText('You cannot create documents')).toBeVisible();
  await page.goto('/audit');
  await expect(page.getByText('Only admins can see the audit log')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('a step taken on an out-of-date page is stopped, not applied', async ({ page, context }) => {
  await page.goto('/documents/doc-0011');
  await actAs(page, 'Sofia Marín');
  // The same reviewer has the document open in a second tab.
  const stale = await context.newPage();
  await stale.goto('/documents/doc-0011');
  await expect(
    stale.getByRole('heading', { level: 1, name: 'Office Visitor Procedure' }),
  ).toBeVisible();

  await takeStep(page, 'Approve');
  await expectStatus(page, 'Approved');

  await nextStep(stale).getByRole('button', { name: 'Request changes' }).click();
  const dialog = stale.getByRole('dialog', { name: 'Request changes' });
  await dialog.getByRole('textbox').fill('One more thing.');
  await dialog.getByRole('button', { name: 'Request changes' }).click();
  await expect(
    dialog.getByText('This document changed while you were looking at it'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Show the latest version' }).click();
  await expect(dialog).toBeHidden();
  await expectStatus(stale, 'Approved');
  await expect(nextStep(stale).getByRole('button', { name: 'Request changes' })).toHaveCount(0);
});
