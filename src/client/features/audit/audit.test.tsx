import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PERSONA_STORAGE_KEY } from '@client/session/session';
import { findPageHeading, renderApp } from '../../../test/renderApp';
import { installTestApi } from '../../../test/testApi';

const SEEDED_EVENTS = 54;

const mainNav = () => screen.getByRole('navigation', { name: 'Main' });
const summary = () => screen.getByText(/^(Showing|No events)/);
const table = () => screen.getByRole('region', { name: 'Audit events' });
const integrity = () => screen.getByRole('region', { name: 'Integrity check' });

function actAs(userId: string) {
  localStorage.setItem(PERSONA_STORAGE_KEY, userId);
}

describe('audit log', () => {
  it('is hidden from people who are not admins', async () => {
    installTestApi();
    renderApp('/audit');
    await findPageHeading('Audit log');

    expect(screen.getByText('Only admins can see the audit log')).toBeInTheDocument();
    expect(screen.getByText(/switch to elif demir/i)).toBeInTheDocument();
    expect(within(mainNav()).queryByRole('link', { name: 'Audit log' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export CSV' })).toBeNull();
  });

  it('lists events newest first, filters them in the URL and pages through them', async () => {
    installTestApi();
    actAs('u-elif');
    const { user } = renderApp('/');
    await findPageHeading();
    await user.click(within(mainNav()).getByRole('link', { name: 'Audit log' }));
    await findPageHeading('Audit log');

    await waitFor(() => {
      expect(summary()).toHaveTextContent(`Showing 1–50 of ${SEEDED_EVENTS} events.`);
    });
    const firstRow = within(table()).getAllByRole('row')[1];
    expect(firstRow).toHaveTextContent(String(SEEDED_EVENTS));

    await user.click(screen.getByRole('link', { name: /^Next page/ }));
    await waitFor(() => {
      expect(summary()).toHaveTextContent(
        `Showing 51–${SEEDED_EVENTS} of ${SEEDED_EVENTS} events.`,
      );
    });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Event' }), 'user.roles_changed');
    await waitFor(() => {
      expect(summary()).toHaveTextContent('Showing 1–1 of 1 event.');
    });
    expect(window.location.search).toBe('?type=user.roles_changed');
    expect(
      within(table()).getByText(/Changed the roles of Tom Hale from Author to Author, Reviewer/),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Event' }), '');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Person' }), 'u-sofia');
    await waitFor(() => {
      expect(summary()).toHaveTextContent(/^Showing 1–\d+ of \d+ events\.$/);
    });
    const rows = within(table()).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toHaveTextContent('Sofia Marín');
  });

  it('opens from a document with only that document’s events', async () => {
    installTestApi();
    actAs('u-elif');
    const { user } = renderApp('/documents/doc-0002');
    await findPageHeading('Expense Reimbursement Procedure');

    await user.click(screen.getByRole('link', { name: 'View in audit log' }));
    await findPageHeading('Audit log');
    await waitFor(() => {
      expect(summary()).toHaveTextContent(/^Showing 1–\d+ of \d+ events\.$/);
    });
    expect(screen.getByText(/Document doc-0002/)).toBeInTheDocument();
    const documentLinks = within(table()).getAllByRole('link');
    for (const link of documentLinks) expect(link).toHaveTextContent('doc-0002');

    await user.click(screen.getByRole('link', { name: 'Show all documents' }));
    await waitFor(() => {
      expect(summary()).toHaveTextContent(`of ${SEEDED_EVENTS} events.`);
    });
  });

  it('verifies the chain in the browser and detects a tampered copy', async () => {
    installTestApi();
    actAs('u-elif');
    const { user } = renderApp('/audit');
    await findPageHeading('Audit log');

    await user.click(within(integrity()).getByRole('button', { name: 'Verify integrity' }));
    expect(
      await within(integrity()).findByText(`All ${SEEDED_EVENTS} events verified in your browser.`),
    ).toBeInTheDocument();
    expect(within(integrity()).getByText(/the server’s own check agrees/i)).toBeInTheDocument();

    await user.click(within(integrity()).getByRole('button', { name: 'Tamper with a local copy' }));
    const middle = Math.floor(SEEDED_EVENTS / 2) + 1;
    expect(
      await within(integrity()).findByText(
        `Demo: event #${middle} was changed in a copy in your browser.`,
      ),
    ).toBeInTheDocument();
    expect(
      within(integrity()).getByText(new RegExp(`Detected at event #${middle}:`)),
    ).toBeInTheDocument();
    // The tamper button is gone until the stored log is verified again.
    expect(within(integrity()).queryByRole('button', { name: /tamper/i })).toBeNull();
  });

  it('exports every matching event as CSV, not just the visible page', async () => {
    installTestApi();
    actAs('u-elif');
    const blobs: Blob[] = [];
    // jsdom has no object URLs; record the blob instead of downloading it.
    URL.createObjectURL = (blob: Blob) => {
      blobs.push(blob);
      return 'blob:audit';
    };
    URL.revokeObjectURL = () => undefined;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { user } = renderApp('/audit');
    await findPageHeading('Audit log');

    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => {
      expect(screen.getByTestId('announcer')).toHaveTextContent(
        `Exported ${SEEDED_EVENTS} events as CSV.`,
      );
    });
    expect(click).toHaveBeenCalledTimes(1);
    const [blob] = blobs;
    if (!blob) throw new Error('Nothing was downloaded');
    expect(blobs).toHaveLength(1);
    const text = await blob.text();
    // A byte order mark first, so spreadsheet apps read UTF-8 (text() strips it).
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = text
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split(/\r?\n/);
    expect(lines[0]).toBe(
      'seq,time,actor_id,actor_name,event_type,document_id,details,prev_hash,hash',
    );
    expect(lines).toHaveLength(SEEDED_EVENTS + 1);
    click.mockRestore();
  });
});
