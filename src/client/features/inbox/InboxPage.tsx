import type { ReactNode } from 'react';
import type { DocumentStatus } from '@shared/domain/model';
import { PageHeader } from '@client/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@client/components/ui/states';
import { DocumentCard } from '@client/features/documents/DocumentCard';
import { useDocumentList } from '@client/features/documents/api';
import { STATUS_META } from '@client/lib/labels';
import { useSession } from '@client/session/session';

const OVERVIEW_STATUSES: DocumentStatus[] = [
  'in_review',
  'changes_requested',
  'approved',
  'published',
];

export function InboxPage() {
  const { currentUser } = useSession();
  const firstName = currentUser.name.split(' ')[0] ?? currentUser.name;
  const isAuthor = currentUser.roles.includes('author');

  return (
    <>
      <PageHeader
        title="Inbox"
        description={`Hi ${firstName} — here is what is waiting for you in the Kestrel Works content studio.`}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-8">
          <TasksSection />
          {isAuthor && <InProgressSection />}
        </div>
        <Overview />
      </div>
    </>
  );
}

function Section({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 flex items-center gap-2 text-lg font-semibold">
        {title}
        {count !== undefined && (
          <span className="bg-surface-muted text-ink-muted rounded-full px-2 text-sm font-medium">
            <span className="sr-only">, </span>
            {count}
            <span className="sr-only"> {count === 1 ? 'document' : 'documents'}</span>
          </span>
        )}
      </h2>
      {children}
    </section>
  );
}

function TasksSection() {
  const { currentUser } = useSession();
  const tasks = useDocumentList({ actionable: true, sort: 'updated_asc', pageSize: 100 });

  return (
    <Section id="tasks-heading" title="Needs your action" count={tasks.data?.total}>
      {tasks.isPending ? (
        <LoadingState label="Loading your tasks…" />
      ) : tasks.isError ? (
        <ErrorState
          title="Your tasks could not be loaded"
          error={tasks.error}
          onRetry={() => void tasks.refetch()}
        />
      ) : tasks.data.items.length === 0 ? (
        <EmptyState title="Nothing needs your action">
          {currentUser.roles.length === 0
            ? `${currentUser.name} has no roles, so they can read documents but not change them. Switch to another demo user to try the workflow.`
            : 'You are all caught up. New work appears here when a document reaches a step you can take.'}
        </EmptyState>
      ) : (
        // Oldest first: the longest-waiting work is at the top.
        <ul className="space-y-3">
          {tasks.data.items.map((document) => (
            <DocumentCard key={document.id} document={document} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function InProgressSection() {
  const waiting = useDocumentList({
    mine: true,
    statuses: ['in_review', 'approved'],
    pageSize: 100,
  });

  return (
    <Section
      id="in-progress-heading"
      title="Your documents with others"
      count={waiting.data?.total}
    >
      {waiting.isPending ? (
        <LoadingState label="Loading your documents…" rows={2} />
      ) : waiting.isError ? (
        <ErrorState
          title="Your documents could not be loaded"
          error={waiting.error}
          onRetry={() => void waiting.refetch()}
        />
      ) : waiting.data.items.length === 0 ? (
        <EmptyState title="None of your documents are in review or waiting to be published" />
      ) : (
        <ul className="space-y-3">
          {waiting.data.items.map((document) => (
            <DocumentCard key={document.id} document={document} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function Overview() {
  const all = useDocumentList({ pageSize: 1 });

  return (
    <aside aria-labelledby="overview-heading" className="lg:pt-0">
      <h2 id="overview-heading" className="mb-3 text-lg font-semibold">
        Workspace at a glance
      </h2>
      {all.isPending ? (
        <LoadingState label="Loading overview…" rows={1} />
      ) : all.isError ? (
        <ErrorState
          title="Overview unavailable"
          error={all.error}
          onRetry={() => void all.refetch()}
        />
      ) : (
        <dl className="border-border bg-surface divide-border divide-y rounded-lg border">
          {OVERVIEW_STATUSES.map((status) => (
            <div key={status} className="flex items-center justify-between px-4 py-3 text-sm">
              <dt className="text-ink-muted">{STATUS_META[status].label}</dt>
              <dd className="font-semibold tabular-nums">{all.data.statusCounts[status]}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-ink-muted mt-2 text-xs">Counts include only documents you can see.</p>
    </aside>
  );
}
