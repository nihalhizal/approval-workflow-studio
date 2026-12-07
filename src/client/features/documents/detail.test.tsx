import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API_ROUTES, USER_HEADER } from '@shared/api';
import { PERSONA_STORAGE_KEY } from '@client/session/session';
import { findPageHeading, renderApp, switchPersona } from '../../../test/renderApp';
import { installTestApi } from '../../../test/testApi';

const workflow = () => screen.getByRole('region', { name: 'Next step' });
const activity = () => screen.getByRole('region', { name: 'Activity' });
const announcer = () => screen.getByTestId('announcer');

function actAs(userId: string) {
  localStorage.setItem(PERSONA_STORAGE_KEY, userId);
}

/** Opens a document by title through the list, as its id depends on the seed order. */
async function openByTitle(user: ReturnType<typeof renderApp>['user'], title: string) {
  await user.click(await screen.findByRole('link', { name: title }));
  return findPageHeading(title);
}

describe('workflow actions', () => {
  it('lets the author submit a draft with a comment, then records it', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');

    await user.click(within(workflow()).getByRole('button', { name: 'Submit for review' }));
    const dialog = await screen.findByRole('dialog', { name: 'Submit for review' });
    expect(within(dialog).getByRole('textbox', { name: /comment \(optional\)/i })).toHaveFocus();
    await user.type(within(dialog).getByRole('textbox'), 'Ready for a look.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit for review' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(announcer()).toHaveTextContent('Submitted for review.');
    // The button that opened the dialog is gone, so focus goes to the page heading.
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    expect(within(workflow()).getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
    // In review, the content is locked.
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    const entry = await within(activity()).findByText(/submitted it for review/);
    expect(entry.closest('li')).toHaveTextContent('Ada Okafor');
    expect(entry.closest('li')).toHaveTextContent('Ready for a look.');
  });

  it('requires a comment when requesting changes', async () => {
    installTestApi();
    actAs('u-sofia');
    const { user } = renderApp('/documents/doc-0011');
    await findPageHeading('Office Visitor Procedure');

    await user.click(within(workflow()).getByRole('button', { name: 'Request changes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request changes' });
    const comment = within(dialog).getByRole('textbox', { name: /comment \(required\)/i });
    await user.click(within(dialog).getByRole('button', { name: 'Request changes' }));
    expect(comment).toHaveFocus();
    expect(comment).toHaveAccessibleDescription(/say what needs to change/i);

    await user.type(comment, 'Please add what happens to visitors after hours.');
    await user.click(within(dialog).getByRole('button', { name: 'Request changes' }));
    await waitFor(() => {
      expect(announcer()).toHaveTextContent('Changes requested.');
    });
    expect(
      await within(activity()).findByText('Please add what happens to visitors after hours.'),
    ).toBeInTheDocument();
    // Sofia has nothing more to do here; the author is next.
    expect(within(workflow()).queryByRole('button')).toBeNull();
  });

  it('keeps separation of duties: an author-reviewer cannot approve their own document', async () => {
    installTestApi();
    actAs('u-tom');
    const { user } = renderApp('/documents?q=open%20source');
    await openByTitle(user, 'Open Source Contribution Guideline');

    expect(within(workflow()).queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(within(workflow()).getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
    await user.click(within(workflow()).getByText('Other steps you cannot take'));
    // Both review steps are refused for the same reason.
    const reasons = within(workflow()).getAllByText(
      /you cannot review or publish a document you wrote/i,
    );
    expect(reasons.map((reason) => reason.closest('li')?.textContent)).toEqual([
      'Request changes: You cannot review or publish a document you wrote.',
      'Approve: You cannot review or publish a document you wrote.',
    ]);
  });

  it('explains to a read-only user why there is nothing to do', async () => {
    installTestApi();
    actAs('u-nora');
    const { user } = renderApp('/documents/doc-0011');
    await findPageHeading('Office Visitor Procedure');

    expect(within(workflow()).queryByRole('button')).toBeNull();
    expect(within(workflow()).getByText(/nothing for you to do/i)).toBeInTheDocument();
    await user.click(within(workflow()).getByText('Why can’t I do more?'));
    expect(within(workflow()).getAllByText(/you need the reviewer role/i)).toHaveLength(2);
    // Roles are checked before ownership, so even withdrawing names the missing role.
    expect(within(workflow()).getByText(/you need the author role/i)).toBeVisible();
    expect(within(activity()).getByText(/you cannot comment/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Add a comment' })).toBeNull();
  });

  it('detects that the document changed meanwhile and shows the latest version', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');

    // Submitted from somewhere else while this page is open.
    await fetch(API_ROUTES.transitions('doc-0013'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [USER_HEADER]: 'u-ada' },
      body: JSON.stringify({ action: 'submit', expectedVersion: 1 }),
    });

    await user.click(within(workflow()).getByRole('button', { name: 'Submit for review' }));
    const dialog = await screen.findByRole('dialog', { name: 'Submit for review' });
    await user.click(within(dialog).getByRole('button', { name: 'Submit for review' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This document changed while you were looking at it',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Show the latest version' }));
    expect(await within(workflow()).findByRole('button', { name: 'Withdraw' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the dialog open with the reason when the server fails', async () => {
    const api = installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');

    await user.click(within(workflow()).getByRole('button', { name: 'Submit for review' }));
    const dialog = await screen.findByRole('dialog', { name: 'Submit for review' });
    api.failWith(500);
    await user.click(within(dialog).getByRole('button', { name: 'Submit for review' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Something went wrong.');
  });
  it('shows what others did when switching back to a persona seen before', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0011');
    await findPageHeading('Office Visitor Procedure');
    // Ada's view of the document is now cached.
    expect(within(activity()).queryByText('Add the after-hours rule.')).toBeNull();

    await switchPersona(user, 'Sofia Marín');
    await user.click(await within(workflow()).findByRole('button', { name: 'Request changes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Request changes' });
    await user.type(within(dialog).getByRole('textbox'), 'Add the after-hours rule.');
    await user.click(within(dialog).getByRole('button', { name: 'Request changes' }));
    await waitFor(() => {
      expect(announcer()).toHaveTextContent('Changes requested.');
    });

    await switchPersona(user, 'Ada Okafor');
    expect(await within(activity()).findByText('Add the after-hours rule.')).toBeInTheDocument();
    expect(
      await within(workflow()).findByRole('button', { name: 'Resubmit for review' }),
    ).toBeInTheDocument();
  });
});

describe('activity and comments', () => {
  it('shows the seeded history, including workflow comments and discussion', async () => {
    installTestApi();
    const { user } = renderApp('/documents?q=expense');
    await openByTitle(user, 'Expense Reimbursement Procedure');

    const feed = activity();
    expect(await within(feed).findByText('created the document')).toBeInTheDocument();
    expect(within(feed).getByText(/requested changes/)).toBeInTheDocument();
    expect(within(feed).getByText(/state the approval limit for team leads/i)).toBeInTheDocument();
    expect(within(feed).getByText('saved revision 2')).toBeInTheDocument();
  });

  it('adds a comment to the activity', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');
    const textbox = await screen.findByRole('textbox', { name: 'Add a comment' });

    await user.click(screen.getByRole('button', { name: 'Comment' }));
    expect(textbox).toHaveFocus();
    expect(textbox).toHaveAccessibleDescription('Write a comment first.');

    await user.type(textbox, 'Should rail be preferred for short trips?');
    await user.click(screen.getByRole('button', { name: 'Comment' }));

    const comment = await within(activity()).findByText(
      'Should rail be preferred for short trips?',
    );
    expect(comment.closest('li')).toHaveTextContent('Ada Okafor');
    expect(comment.closest('li')).toHaveTextContent('commented');
    expect(textbox).toHaveValue('');
    expect(announcer()).toHaveTextContent('Comment added.');
  });
});

describe('revision comparison', () => {
  it('compares the latest two revisions word by word', async () => {
    installTestApi();
    const { user } = renderApp('/documents?q=expense');
    await openByTitle(user, 'Expense Reimbursement Procedure');

    const section = screen.getByRole('region', { name: 'Compare revisions' });
    expect(await within(section).findByRole('combobox', { name: 'From' })).toHaveDisplayValue(
      /^Revision 1/,
    );
    expect(within(section).getByRole('combobox', { name: 'To' })).toHaveDisplayValue(/^Revision 2/);
    expect(within(section).getByText(/^Revision 1 → 2: 1 field changed \(text\)/)).toBeVisible();
    // Added text is marked, and says so to screen readers.
    const added = section.querySelectorAll('ins');
    expect(added.length).toBeGreaterThan(1);
    expect([...added].map((node) => node.textContent).join(' ')).toMatch(/\[added: .*\]/);
  });

  it('says when there is only one revision, and compares after an edit', async () => {
    installTestApi();
    const { user } = renderApp('/documents/doc-0013');
    await findPageHeading('Travel Booking Guideline');
    const section = screen.getByRole('region', { name: 'Compare revisions' });
    expect(await within(section).findByText(/there is one revision so far/i)).toBeVisible();

    await user.click(screen.getByRole('link', { name: 'Edit' }));
    const title = await screen.findByRole('textbox', { name: /^title/i });
    await user.clear(title);
    await user.type(title, 'Business Travel Booking Guideline');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await findPageHeading('Business Travel Booking Guideline');

    const compare = screen.getByRole('region', { name: 'Compare revisions' });
    expect(
      await within(compare).findByText(/^Revision 1 → 2: 1 field changed \(title\)/),
    ).toBeVisible();
    expect(compare.querySelector('dd ins')).toHaveTextContent('[added: Business ]');

    // The same revision on both sides is not a comparison.
    await user.selectOptions(within(compare).getByRole('combobox', { name: 'From' }), '2');
    expect(within(compare).getByText('Choose two different revisions to compare.')).toBeVisible();
  });
});
