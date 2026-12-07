import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { API_ROUTES, type SessionResponse } from '@shared/api';
import { ErrorState } from '@client/components/ui/states';
import { apiRequest } from '@client/lib/api';
import {
  SESSION_QUERY_KEY,
  SessionContext,
  readStoredPersona,
  storePersona,
  userQueryKey,
  type SessionValue,
} from './session';

/**
 * Loads the visitor's demo workspace and tracks which persona the app acts as.
 * Children render only once both are known.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: ({ signal }) => apiRequest<SessionResponse>(API_ROUTES.session, { signal }),
    staleTime: Infinity,
  });
  const [chosenId, setChosenId] = useState(readStoredPersona);
  const queryClient = useQueryClient();

  const value = useMemo((): SessionValue | null => {
    const session = query.data;
    if (!session) return null;
    const usersById = new Map(session.users.map((user) => [user.id, user]));
    // A stored persona that no longer exists falls back to the default.
    const currentUser =
      (chosenId !== null ? usersById.get(chosenId) : undefined) ??
      usersById.get(session.defaultUserId) ??
      session.users[0];
    if (!currentUser) return null;
    return {
      session,
      currentUser,
      usersById,
      switchUser: (id) => {
        // While acting as someone else, the data may have changed: what this
        // persona cached earlier is shown at once but refetched, never trusted.
        void queryClient.invalidateQueries({ queryKey: userQueryKey(id), refetchType: 'none' });
        setChosenId(id);
        storePersona(id);
      },
    };
  }, [query.data, chosenId, queryClient]);

  if (query.isError) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <ErrorState
          title="The demo could not start"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </main>
    );
  }
  if (!value) {
    return (
      <div role="status" className="text-ink-muted grid min-h-dvh place-items-center text-sm">
        Preparing your demo workspace…
      </div>
    );
  }
  return <SessionContext value={value}>{children}</SessionContext>;
}
