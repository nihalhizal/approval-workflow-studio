import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { API_ROUTES, type SessionResponse } from '@shared/api';
import { Button } from '@client/components/ui/Button';
import { ConfirmDialog } from '@client/components/ui/ConfirmDialog';
import { ResetIcon } from '@client/components/ui/icons';
import { apiRequest, errorMessage } from '@client/lib/api';
import { formatDateTime } from '@client/lib/format';
import { SESSION_QUERY_KEY, useSession } from '@client/session/session';
import { useAnnounce } from './announcer';

/** Explains the private demo workspace and lets the visitor restore the seed data. */
export function WorkspaceFooter() {
  const { session } = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const announce = useAnnounce();
  const [open, setOpen] = useState(false);

  const reset = useMutation({
    mutationFn: () => apiRequest<SessionResponse>(API_ROUTES.workspaceReset, { method: 'POST' }),
    onSuccess: async (fresh) => {
      // Everything cached belongs to the old data.
      queryClient.removeQueries({ queryKey: ['user'] });
      queryClient.setQueryData(SESSION_QUERY_KEY, fresh);
      setOpen(false);
      await navigate('/');
      announce('Demo data restored.');
    },
  });

  return (
    <footer className="border-border bg-surface border-t">
      <div className="text-ink-muted mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          This is your private demo workspace with synthetic data. Changes stay yours and expire
          after 24 hours without use (currently{' '}
          <time dateTime={session.expiresAt}>{formatDateTime(session.expiresAt)}</time>).
        </p>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            reset.reset();
            setOpen(true);
          }}
        >
          <ResetIcon />
          Reset demo data
        </Button>
      </div>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Reset demo data?"
        description="All documents, comments, role changes and audit events in your workspace go back to the original demo data. This cannot be undone."
        confirmLabel="Reset data"
        tone="danger"
        pending={reset.isPending}
        error={reset.isError ? errorMessage(reset.error) : undefined}
        onConfirm={() => {
          reset.mutate();
        }}
      />
    </footer>
  );
}
