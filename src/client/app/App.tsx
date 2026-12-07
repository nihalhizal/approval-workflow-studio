import { type QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { API_ROUTES, type HealthResponse } from '@shared/api';
import { fetchJson } from '@client/lib/api';
import { createQueryClient } from './queryClient';

export function App({ queryClient }: { queryClient?: QueryClient }) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <div className="flex min-h-dvh flex-col">
        <header className="border-border bg-surface border-b">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
            <img src="/favicon.svg" alt="" width={28} height={28} />
            <span className="text-base font-semibold">Approval Workflow Studio</span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <h1 className="text-2xl font-semibold tracking-tight">Kestrel Works content studio</h1>
          <p className="text-ink-muted mt-2 max-w-prose">
            Policy and knowledge articles move from draft through review and approval to
            publication. Every action is permission-checked and recorded in an audit trail.
          </p>
          <ApiStatus />
        </main>
      </div>
    </QueryClientProvider>
  );
}

function ApiStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => fetchJson<HealthResponse>(API_ROUTES.health, { signal }),
    retry: false,
  });

  return (
    <section
      aria-labelledby="api-status-heading"
      className="border-border bg-surface mt-8 max-w-md rounded-lg border p-4"
    >
      <h2 id="api-status-heading" className="text-sm font-semibold">
        API status
      </h2>
      <div role="status" className="mt-2 text-sm">
        {health.isPending && <span className="text-ink-muted">Checking the API…</span>}
        {health.isSuccess && <span className="text-success font-medium">Connected</span>}
        {health.isError && (
          <span className="flex flex-wrap items-center gap-3">
            <span className="text-danger font-medium">{health.error.message}</span>
            <button
              type="button"
              onClick={() => void health.refetch()}
              className="border-border-strong hover:bg-surface-muted rounded-md border px-2.5 py-1 font-medium"
            >
              Retry
            </button>
          </span>
        )}
      </div>
    </section>
  );
}
