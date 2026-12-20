import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API_ROUTES, USER_HEADER } from '@shared/api';
import { PERSONA_STORAGE_KEY } from '@client/session/session';
import { findPageHeading, renderApp, switchPersona } from '../../test/renderApp';
import { installTestApi } from '../../test/testApi';
import { MemoryRateLimiter } from '../../server/rateLimit';

const tasks = () => screen.getByRole('region', { name: /needs your action/i });

describe('app shell', () => {
  it('opens the inbox as the default persona with their tasks', async () => {
    installTestApi();
    renderApp();

    expect(await findPageHeading('Inbox')).toBeInTheDocument();
    expect(document.title).toBe('Inbox · Approval Workflow Studio');
    expect(screen.getByRole('button', { name: /acting as ada okafor author/i })).toBeVisible();

    // Ada's own draft is waiting for her to submit it.
    const card = await within(tasks()).findByRole('link', { name: 'Travel Booking Guideline' });
    expect(card.closest('li')).toHaveTextContent('Ready to submit');
    // Her documents in review are listed separately, not as tasks.
    const others = screen.getByRole('region', { name: /your documents with others/i });
    expect(
      await within(others).findByRole('link', { name: 'Office Visitor Procedure' }),
    ).toBeVisible();
  });

  it('switches persona, refetches with their permissions and remembers the choice', async () => {
    const api = installTestApi();
    const { user } = renderApp();
    await within(await findRegion()).findByRole('link', { name: 'Travel Booking Guideline' });

    await switchPersona(user, 'Sofia Marín');

    expect(await screen.findByTestId('announcer')).toHaveTextContent(
      'Now acting as Sofia Marín, Reviewer.',
    );
    const review = await within(tasks()).findAllByText('Waiting for your review');
    expect(review.length).toBeGreaterThan(0);
    // A reviewer never sees someone else's draft.
    expect(within(tasks()).queryByRole('link', { name: 'Travel Booking Guideline' })).toBeNull();
    expect(screen.queryByRole('region', { name: /your documents with others/i })).toBeNull();
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toBe('u-sofia');
    expect(api.requests.some((r) => r.includes('actionable=true'))).toBe(true);
  });

  it('explains an empty inbox for a user without roles', async () => {
    installTestApi();
    localStorage.setItem(PERSONA_STORAGE_KEY, 'u-nora');
    renderApp();

    expect(await screen.findByText('Nothing needs your action')).toBeVisible();
    expect(screen.getByText(/nora lind has no roles/i)).toBeVisible();
  });

  it('falls back to the default persona when the stored one is unknown', async () => {
    installTestApi();
    localStorage.setItem(PERSONA_STORAGE_KEY, 'u-removed');
    renderApp();

    expect(await screen.findByRole('button', { name: /acting as ada okafor/i })).toBeVisible();
  });

  it('opens a document and moves focus to its heading', async () => {
    installTestApi();
    const { user } = renderApp();
    const link = await within(await findRegion()).findByRole('link', {
      name: 'Travel Booking Guideline',
    });

    await user.click(link);

    const heading = await findPageHeading('Travel Booking Guideline');
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(screen.getByText(/book flights and trains through the travel portal/i)).toBeVisible();
    const details = screen.getByRole('complementary', { name: 'Document details' });
    expect(within(details).getByText('Ada Okafor')).toBeVisible();
    expect(within(details).getByText('travel')).toBeVisible();
  });

  it('treats someone else’s draft as not found', async () => {
    installTestApi();
    // The seeded "Laptop Refresh Procedure" is Leo's draft; Ada may not see it.
    renderApp('/documents/doc-0014');

    expect(await findPageHeading('Document not found')).toBeVisible();
    expect(screen.getByText(/drafts are visible only to their author and admins/i)).toBeVisible();
  });

  it('shows a not-found page for unknown addresses', async () => {
    installTestApi();
    renderApp('/nowhere');
    expect(await findPageHeading('Page not found')).toBeVisible();
  });

  it('resets the demo data after confirmation', async () => {
    installTestApi();
    const { user } = renderApp();
    await within(await findRegion()).findByRole('link', { name: 'Travel Booking Guideline' });

    // Create a draft through the API, as Ada.
    await fetch(API_ROUTES.documents, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [USER_HEADER]: 'u-ada' },
      body: JSON.stringify({
        title: 'Temporary Note',
        summary: '',
        body: 'Will be gone after the reset.',
        category: 'announcement',
        tags: [],
      }),
    });

    await user.click(screen.getByRole('button', { name: /reset demo data/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Reset demo data?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reset data' }));

    await waitFor(() => {
      expect(screen.getByTestId('announcer')).toHaveTextContent('Demo data restored.');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    await within(tasks()).findByRole('link', { name: 'Travel Booking Guideline' });
    expect(within(tasks()).queryByRole('link', { name: 'Temporary Note' })).toBeNull();
  });

  it('returns focus to the reset button when the dialog is cancelled', async () => {
    installTestApi();
    const { user } = renderApp();
    await within(await findRegion()).findByRole('link', { name: 'Travel Booking Guideline' });

    const trigger = screen.getByRole('button', { name: /reset demo data/i });
    await user.click(trigger);
    await screen.findByRole('dialog', { name: 'Reset demo data?' });
    await user.keyboard('{Escape}');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(trigger).toHaveFocus();
  });

  it('shows an error with a retry when the demo cannot start', async () => {
    const api = installTestApi();
    api.failWith(0);
    const { user } = renderApp();

    expect(await screen.findByText('The demo could not start')).toBeVisible();
    expect(screen.getByText(/could not reach the server/i)).toBeVisible();

    api.failWith(null);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await findPageHeading('Inbox')).toBeVisible();
  });

  it('explains when too many demo workspaces were started, without a pointless retry', async () => {
    installTestApi({
      workspaceCreationLimit: {
        limiter: new MemoryRateLimiter(0),
        clientKey: () => '203.0.113.9',
      },
    });
    renderApp();

    expect(await screen.findByText('The demo could not start')).toBeVisible();
    expect(
      screen.getByText(/too many new demo workspaces were started from your network/i),
    ).toBeVisible();
    expect(screen.getByText(/try again in 10 minutes/i)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('offers a skip link to the main content', async () => {
    installTestApi();
    renderApp();
    await findPageHeading('Inbox');
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
  });
});

async function findRegion() {
  return screen.findByRole('region', { name: /needs your action/i });
}
