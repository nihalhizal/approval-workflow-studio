import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@client/app/App';
import { createQueryClient } from '@client/app/queryClient';

/** Renders the whole app at `url` with a fresh query cache that does not retry. */
export function renderApp(url = '/') {
  window.history.replaceState(null, '', url);
  // The app's own cache settings (stale times included), so tests see the same
  // caching behaviour as users; only retries are off, to fail fast.
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retry: false, gcTime: Infinity },
    mutations: { retry: false },
  });
  const user = userEvent.setup();
  render(<App queryClient={queryClient} />);
  return { user, queryClient };
}

/** Waits until the app has its session and shows a page heading. */
export function findPageHeading(name?: string | RegExp) {
  return screen.findByRole('heading', { level: 1, ...(name === undefined ? {} : { name }) });
}

/** Switches the demo persona through the header menu, as a user would. */
export async function switchPersona(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: /switch demo user/i }));
  await user.click(await screen.findByRole('menuitemradio', { name: new RegExp(name) }));
}
