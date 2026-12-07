import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API_ROUTES, USER_HEADER, type DocumentResponse } from '@shared/api';
import { PERSONA_STORAGE_KEY } from '@client/session/session';
import { findPageHeading, renderApp, switchPersona } from '../../../test/renderApp';
import { installTestApi } from '../../../test/testApi';

const resultStatus = () => screen.findByText(/^(Showing|No documents)/);
const cardTitles = () =>
  within(screen.getByRole('list', { name: 'Results' }))
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);

/** Changes a document behind the app's back, as another browser tab would. */
async function editAsAda(id: string, change: { title: string }) {
  const headers = { 'Content-Type': 'application/json', [USER_HEADER]: 'u-ada' };
  const current = (await (
    await fetch(API_ROUTES.document(id), { headers })
  ).json()) as DocumentResponse;
  const { summary, body, category, tags, version } = current.document;
  await fetch(API_ROUTES.document(id), {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ...change, summary, body, category, tags, expectedVersion: version }),
  });
}

describe('document list', () => {
  it('pages through every document the persona can see', async () => {
    installTestApi();
    const { user } = renderApp('/documents');

    expect(await findPageHeading('Documents')).toBeInTheDocument();
    // Ada sees all 14 seeded documents except Leo's draft.
    expect(await resultStatus()).toHaveTextContent('Showing 1–10 of 13 documents.');
    expect(screen.queryByRole('link', { name: 'Laptop Refresh Procedure' })).toBeNull();

    await user.click(screen.getByRole('link', { name: /next page/i }));
    expect(await screen.findByText('Showing 11–13 of 13 documents.')).toBeInTheDocument();
    expect(window.location.search).toBe('?page=2');
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });

  it('filters by status with counts, and the URL keeps the filter', async () => {
    installTestApi();
    const { user } = renderApp('/documents');
    await resultStatus();

    const statusNav = screen.getByRole('navigation', { name: 'Filter by status' });
    await user.click(within(statusNav).getByRole('link', { name: /^published/i }));

    expect(await screen.findByText('Showing 1–5 of 5 documents.')).toBeInTheDocument();
    expect(window.location.search).toBe('?status=published');
    expect(within(statusNav).getByRole('link', { name: /^published/i })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Travel Booking Guideline' })).toBeNull();
  });

  it('searches as you type and offers to clear filters when nothing matches', async () => {
    installTestApi();
    const { user } = renderApp('/documents');
    await resultStatus();

    const search = screen.getByRole('searchbox', { name: 'Search' });
    await user.type(search, 'runbook');
    expect(await screen.findByText('Showing 1–1 of 1 document.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Incident Response Runbook' })).toBeInTheDocument();
    expect(window.location.search).toBe('?q=runbook');

    await user.clear(search);
    await user.type(search, 'no such words{Enter}');
    expect(await screen.findByText('No documents match these filters.')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Clear filters' }));
    expect(await screen.findByText('Showing 1–10 of 13 documents.')).toBeInTheDocument();
    expect(search).toHaveValue('');
  });

  it('sorts and filters by category and authorship', async () => {
    installTestApi();
    const { user } = renderApp('/documents');
    await resultStatus();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Guideline');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'Title A–Z');
    await waitFor(() => {
      expect(cardTitles()).toEqual([
        'Accessibility Standards for Internal Tools',
        'Open Source Contribution Guideline',
        'Password and Multi-Factor Authentication Guideline',
        'Travel Booking Guideline',
      ]);
    });

    await user.click(screen.getByRole('checkbox', { name: 'Only documents I wrote' }));
    await waitFor(() => {
      expect(cardTitles()).not.toContain('Open Source Contribution Guideline');
    });
    expect(window.location.search).toBe('?category=guideline&mine=true&sort=title_asc');
  });

  it('offers creating documents only to authors', async () => {
    installTestApi();
    const { user } = renderApp('/documents');
    expect(await screen.findByRole('link', { name: 'New document' })).toBeInTheDocument();

    await switchPersona(user, 'Nora Lind');
    await resultStatus();
    expect(screen.queryByRole('link', { name: 'New document' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Only documents I wrote' })).toBeNull();
  });
});

describe('creating a document', () => {
  it('shows what is missing, then saves a draft and opens it', async () => {
    installTestApi();
    const { user } = renderApp('/documents/new');
    await findPageHeading('New document');

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    const title = screen.getByRole('textbox', { name: /^title/i });
    expect(title).toHaveFocus();
    expect(title).toHaveAccessibleDescription('Enter a title of at least 3 characters.');
    expect(screen.getByRole('combobox', { name: /category/i })).toHaveAccessibleDescription(
      'Choose a category.',
    );
    expect(screen.getByRole('textbox', { name: /^text/i })).toBeInvalid();

    await user.type(title, 'Desk Booking Guideline');
    await user.selectOptions(screen.getByRole('combobox', { name: /category/i }), 'Guideline');
    await user.type(
      screen.getByRole('textbox', { name: /^text/i }),
      'Book a desk a day ahead.{Enter}{Enter}Release it if plans change.',
    );
    await user.type(screen.getByRole('textbox', { name: /^tags/i }), 'Office, desks, office');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await findPageHeading('Desk Booking Guideline')).toHaveFocus();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Release it if plans change.')).toBeInTheDocument();
    // The server normalized the tags: lower case, no duplicates.
    const details = screen.getByRole('complementary', { name: 'Document details' });
    expect(within(details).getByText('office')).toBeInTheDocument();
    expect(within(details).getByText('desks')).toBeInTheDocument();
    expect(screen.getByTestId('announcer')).toHaveTextContent('Draft saved.');
  });

  it('explains why someone without the Author role cannot create', async () => {
    installTestApi();
    localStorage.setItem(PERSONA_STORAGE_KEY, 'u-priya');
    renderApp('/documents/new');

    expect(await screen.findByText('You cannot create documents')).toBeInTheDocument();
    expect(screen.getByText(/you need the author role/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
  });

  it('keeps the input and explains when the server fails', async () => {
    const api = installTestApi();
    const { user } = renderApp('/documents/new');
    await findPageHeading('New document');

    await user.type(screen.getByRole('textbox', { name: /^title/i }), 'Desk Booking');
    await user.selectOptions(screen.getByRole('combobox', { name: /category/i }), 'Guideline');
    await user.type(screen.getByRole('textbox', { name: /^text/i }), 'Text.');
    api.failWith(500);
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your changes were not saved');
    expect(screen.getByRole('textbox', { name: /^title/i })).toHaveValue('Desk Booking');
  });
});

describe('editing a document', () => {
  it('lets the author edit their draft and stores a new revision', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');

    await user.click(screen.getByRole('link', { name: 'Edit' }));
    const title = await screen.findByRole('textbox', { name: /^title/i });
    expect(title).toHaveValue('Travel Booking Guideline');
    await user.clear(title);
    await user.type(title, 'Business Travel Guideline');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await findPageHeading('Business Travel Guideline')).toBeInTheDocument();
    const details = screen.getByRole('complementary', { name: 'Document details' });
    expect(within(details).getByText('Revision').nextElementSibling).toHaveTextContent(
      /^2 \(version/,
    );
    expect(screen.getByTestId('announcer')).toHaveTextContent('Changes saved.');

    // Lists show the new title too.
    await user.click(screen.getByRole('link', { name: 'All documents' }));
    expect(await screen.findByRole('link', { name: 'Business Travel Guideline' })).toBeVisible();
  });

  it('offers no Edit link when the rules do not allow it', async () => {
    installTestApi();
    // Ada's own document, but it is in review.
    renderApp('/documents/doc-0011');
    await findPageHeading('Office Visitor Procedure');
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });

  it('explains why a document cannot be edited when opened directly', async () => {
    installTestApi();
    renderApp('/documents/doc-0011/edit');
    expect(await screen.findByText('You cannot edit this document')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('warns before leaving with unsaved changes', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013/edit');
    const title = await screen.findByRole('textbox', { name: /^title/i });
    await user.type(title, ' (draft)');

    await user.click(screen.getByRole('link', { name: 'Inbox' }));
    let dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(title).toHaveValue('Travel Booking Guideline (draft)');

    await user.click(screen.getByRole('link', { name: 'Inbox' }));
    dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }));
    expect(await findPageHeading('Inbox')).toBeInTheDocument();
  });

  it('does not warn when nothing changed', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013/edit');
    await screen.findByRole('textbox', { name: /^title/i });
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await findPageHeading('Travel Booking Guideline')).toBeInTheDocument();
  });

  it('detects a conflicting change and can save over it', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013/edit');
    const title = await screen.findByRole('textbox', { name: /^title/i });

    await editAsAda('doc-0013', { title: 'Changed Elsewhere' });
    await user.clear(title);
    await user.type(title, 'Changed Here');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Someone else changed this document');
    expect(title).toHaveValue('Changed Here');

    await user.click(within(alert).getByRole('button', { name: 'Save mine over theirs' }));
    expect(await findPageHeading('Changed Here')).toBeInTheDocument();
  });

  it('can discard its changes after a conflict and start from the latest version', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013/edit');
    const title = await screen.findByRole('textbox', { name: /^title/i });

    await editAsAda('doc-0013', { title: 'Changed Elsewhere' });
    await user.clear(title);
    await user.type(title, 'Changed Here');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const alert = await screen.findByRole('alert');
    await user.click(
      within(alert).getByRole('button', { name: 'Discard mine and load the latest' }),
    );
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: /^title/i })).toHaveValue('Changed Elsewhere');
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
