import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PERSONA_STORAGE_KEY } from '@client/session/session';
import { findPageHeading, renderApp, switchPersona } from '../../../test/renderApp';
import { installTestApi } from '../../../test/testApi';

const members = () => screen.getByRole('region', { name: 'Workspace members' });
const matrix = () => screen.getByRole('region', { name: 'Permissions by role' });
const mainNav = () => screen.getByRole('navigation', { name: 'Main' });

function actAs(userId: string) {
  localStorage.setItem(PERSONA_STORAGE_KEY, userId);
}

function memberRow(name: string) {
  const row = within(members()).getByText(name).closest('li');
  if (!row) throw new Error(`No row for ${name}`);
  return row;
}

describe('people', () => {
  it('shows everyone and the permission matrix, read-only for non-admins', async () => {
    installTestApi();
    const { user } = renderApp('/');
    await findPageHeading();
    await user.click(within(mainNav()).getByRole('link', { name: 'People' }));
    await findPageHeading('People');

    expect(within(members()).getAllByRole('listitem')).toHaveLength(8);
    expect(memberRow('Nora Lind')).toHaveTextContent('No roles');
    expect(memberRow('Ada Okafor')).toHaveTextContent('(you)');
    expect(screen.queryByRole('button', { name: /edit roles/i })).toBeNull();

    const reviewRow = within(matrix()).getByRole('row', { name: /^Approve/ });
    const cells = within(reviewRow).getAllByRole('cell');
    // Author, Reviewer, Publisher, Admin, then the condition.
    // The dash is decorative; screen readers hear Yes or No.
    expect(cells.map((cell) => cell.textContent.replace('—', ''))).toEqual([
      'No',
      'Yes',
      'No',
      'No',
      expect.stringMatching(/never on their own documents/i),
    ]);
    const rolesRow = within(matrix()).getByRole('row', { name: /change people’s roles/i });
    expect(within(rolesRow).getAllByRole('cell')[3]).toHaveTextContent('Yes');
  });

  it('lets an admin change roles, which takes effect at once', async () => {
    installTestApi();
    actAs('u-elif');
    const { user } = renderApp('/people');
    await findPageHeading('People');

    const open = screen.getByRole('button', { name: 'Edit roles of Ada Okafor' });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Edit roles of Ada Okafor' });
    expect(within(dialog).getByRole('checkbox', { name: 'Author' })).toBeChecked();
    const save = within(dialog).getByRole('button', { name: 'Save roles' });
    expect(save).toBeDisabled();

    const admin = within(dialog).getByRole('checkbox', { name: 'Admin' });
    expect(admin).toHaveAccessibleDescription(/audit log/i);
    await user.click(admin);
    await user.click(save);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByTestId('announcer')).toHaveTextContent('Ada Okafor now has: Author, Admin.');
    expect(memberRow('Ada Okafor')).toHaveTextContent('Admin');
    expect(open).toHaveFocus();

    // Ada can now open the audit log, which recorded the change.
    await switchPersona(user, 'Ada Okafor');
    await user.click(within(mainNav()).getByRole('link', { name: 'Audit log' }));
    await findPageHeading('Audit log');
    expect(
      await screen.findByText('Changed the roles of Ada Okafor from Author to Author, Admin'),
    ).toBeInTheDocument();
  });

  it('keeps at least one admin', async () => {
    installTestApi();
    actAs('u-elif');
    const { user } = renderApp('/people');
    await findPageHeading('People');

    await user.click(screen.getByRole('button', { name: 'Edit roles of Elif Demir' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit roles of Elif Demir' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Admin' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save roles' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The workspace needs at least one admin.',
    );
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(memberRow('Elif Demir')).toHaveTextContent('Admin');
  });
});
