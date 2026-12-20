import { expect, test } from './fixtures';

/**
 * Each visitor works in their own copy of the demo: what one browser changes,
 * another never sees, and resetting brings back the original data.
 */

const DOCUMENT = '/documents/doc-0002';

test('two browsers work in separate workspaces, and a reset restores the demo data', async ({
  page,
  browser,
}) => {
  const note = `Isolation check ${crypto.randomUUID().slice(0, 8)}`;

  // First visitor comments on a published document.
  await page.goto(DOCUMENT);
  await page.getByRole('textbox', { name: 'Add a comment' }).fill(note);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByText(note)).toBeVisible();

  // A second visitor, in a browser of their own, does not see it.
  const other = await browser.newContext();
  try {
    const otherPage = await other.newPage();
    await otherPage.goto(DOCUMENT);
    await expect(otherPage.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(otherPage.getByRole('textbox', { name: 'Add a comment' })).toBeVisible();
    await expect(otherPage.getByText(note)).toHaveCount(0);
  } finally {
    await other.close();
  }

  // The first visitor resets their workspace: the comment is gone.
  await page.getByRole('button', { name: /reset demo data/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset demo data?' });
  await dialog.getByRole('button', { name: 'Reset data' }).click();
  await expect(dialog).toBeHidden();
  await page.goto(DOCUMENT);
  await expect(page.getByRole('textbox', { name: 'Add a comment' })).toBeVisible();
  await expect(page.getByText(note)).toHaveCount(0);
});
