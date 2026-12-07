import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AUDIT_EVENT_TYPES, type AuditEvent } from '@shared/domain/audit';
import { decideCapability, describeDenial } from '@shared/domain/policy';
import {
  DEFAULT_AUDIT_PAGE_SIZE,
  auditSearchParams,
  parseAuditParams,
  type AuditQuery,
} from '@shared/queries';
import { useAnnounce } from '@client/app/announcer';
import { PageHeader } from '@client/components/PageHeader';
import { Pagination } from '@client/components/Pagination';
import { Button } from '@client/components/ui/Button';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import { EmptyState, ErrorState, LoadingState } from '@client/components/ui/states';
import { errorMessage } from '@client/lib/api';
import {
  EVENT_TYPE_LABELS,
  describeEvent,
  eventDocumentId,
  shortHash,
} from '@client/lib/auditText';
import { cn } from '@client/lib/cn';
import { downloadText, toCsv } from '@client/lib/csv';
import { formatDateTime } from '@client/lib/format';
import { useSession } from '@client/session/session';
import { useAuditPage, useAuditRequests } from './api';
import { IntegrityPanel } from './IntegrityPanel';

const DEFAULT_QUERY: AuditQuery = {
  type: null,
  actorId: null,
  documentId: null,
  page: 1,
  pageSize: DEFAULT_AUDIT_PAGE_SIZE,
};

function readQuery(params: URLSearchParams): AuditQuery {
  const parsed = parseAuditParams(params);
  return parsed.success ? { ...parsed.query, pageSize: DEFAULT_AUDIT_PAGE_SIZE } : DEFAULT_QUERY;
}

function toSearch(query: AuditQuery): string {
  const { type, actorId, documentId, page } = query;
  const search = auditSearchParams({ type, actorId, documentId, page }).toString();
  return search ? `?${search}` : '';
}

export function AuditPage() {
  const { currentUser } = useSession();
  const decision = decideCapability(currentUser, 'view_audit_log');

  if (!decision.allowed) {
    return (
      <>
        <PageHeader title="Audit log" />
        <EmptyState title="Only admins can see the audit log">
          {describeDenial(decision)} Switch to Elif Demir, the platform administrator, to see it.
        </EmptyState>
      </>
    );
  }
  return <AuditLog />;
}

function AuditLog() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = readQuery(searchParams);
  const audit = useAuditPage(query);
  const { session, usersById } = useSession();

  const update = (change: Partial<AuditQuery>) => {
    setSearchParams(toSearch({ ...query, page: 1, ...change }), { preventScrollReset: true });
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every change in your workspace, newest first."
        actions={<ExportButton query={query} />}
      />
      <IntegrityPanel />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <FilterSelect
          label="Event"
          value={query.type ?? ''}
          onChange={(value) => {
            update({ type: AUDIT_EVENT_TYPES.find((type) => type === value) ?? null });
          }}
          options={[
            { value: '', label: 'All events' },
            ...AUDIT_EVENT_TYPES.map((type) => ({ value: type, label: EVENT_TYPE_LABELS[type] })),
          ]}
        />
        <FilterSelect
          label="Person"
          value={query.actorId ?? ''}
          onChange={(value) => {
            update({ actorId: value === '' ? null : value });
          }}
          options={[
            { value: '', label: 'Everyone' },
            ...session.users.map((user) => ({ value: user.id, label: user.name })),
          ]}
        />
        {query.documentId && (
          <p className="flex h-10 items-center gap-2 text-sm">
            Document {query.documentId}
            <Link
              to={toSearch({ ...query, documentId: null, page: 1 })}
              className="text-accent-strong underline"
            >
              Show all documents
            </Link>
          </p>
        )}
      </div>

      {audit.isPending ? (
        <LoadingState label="Loading the audit log…" rows={4} />
      ) : audit.isError ? (
        <ErrorState
          title="The audit log could not be loaded"
          error={audit.error}
          onRetry={() => void audit.refetch()}
        />
      ) : (
        <div
          aria-busy={audit.isPlaceholderData}
          className={cn(audit.isPlaceholderData && 'opacity-60')}
        >
          <p role="status" className="text-ink-muted mb-3 text-sm">
            {audit.data.total === 0
              ? 'No events match these filters.'
              : `Showing ${(audit.data.page - 1) * audit.data.pageSize + 1}–${
                  (audit.data.page - 1) * audit.data.pageSize + audit.data.items.length
                } of ${audit.data.total} ${audit.data.total === 1 ? 'event' : 'events'}.`}
          </p>
          {audit.data.items.length > 0 && (
            <EventTable events={audit.data.items} usersById={usersById} />
          )}
          <Pagination
            page={audit.data.page}
            pageCount={Math.max(1, Math.ceil(audit.data.total / audit.data.pageSize))}
            hrefFor={(page) => toSearch({ ...query, page })}
          />
        </div>
      )}
    </>
  );
}

function EventTable({
  events,
  usersById,
}: {
  events: readonly AuditEvent[];
  usersById: ReturnType<typeof useSession>['usersById'];
}) {
  return (
    // Scrolls sideways on small screens; focusable so keyboard users can scroll it too.
    <div
      role="region"
      aria-label="Audit events"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable region must be reachable by keyboard (WCAG 2.1.1)
      tabIndex={0}
      className="border-border bg-surface relative overflow-x-auto rounded-lg border"
    >
      <table className="w-full min-w-[48rem] text-left text-sm">
        <caption className="sr-only">Audit events, newest first</caption>
        <thead className="bg-surface-muted text-ink-muted">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              #
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Time
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Person
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Event
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Document
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Hash
            </th>
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {events.map((event) => {
            const documentId = eventDocumentId(event);
            return (
              <tr key={event.seq} className="align-top">
                <td className="px-3 py-2 tabular-nums">{event.seq}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {usersById.get(event.actorId)?.name ?? event.actorId}
                </td>
                <td className="px-3 py-2">{describeEvent(event.payload, usersById)}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {documentId ? (
                    <Link to={`/documents/${documentId}`} className="text-accent-strong underline">
                      {documentId}
                    </Link>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <code className="font-mono text-xs" title={event.hash}>
                    {shortHash(event.hash)}
                  </code>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Exports every event matching the filters (all pages), not just the visible page. */
function ExportButton({ query }: { query: AuditQuery }) {
  const requests = useAuditRequests();
  const { usersById } = useSession();
  const announce = useAnnounce();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const exportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const events = await requests.allMatching({
        type: query.type,
        actorId: query.actorId,
        documentId: query.documentId,
      });
      const csv = toCsv(
        [
          'seq',
          'time',
          'actor_id',
          'actor_name',
          'event_type',
          'document_id',
          'details',
          'prev_hash',
          'hash',
        ],
        events.map((event) => [
          String(event.seq),
          event.at,
          event.actorId,
          usersById.get(event.actorId)?.name ?? '',
          event.payload.type,
          eventDocumentId(event) ?? '',
          describeEvent(event.payload, usersById),
          event.prevHash,
          event.hash,
        ]),
      );
      downloadText('audit-log.csv', csv);
      announce(`Exported ${events.length} ${events.length === 1 ? 'event' : 'events'} as CSV.`);
    } catch (failure) {
      setError(failure);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button onClick={() => void exportCsv()} disabled={exporting}>
        {exporting ? 'Exporting…' : 'Export CSV'}
      </Button>
      {error !== null && (
        <p role="alert" className="text-danger text-sm">
          Export failed: {errorMessage(error)}
        </p>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 sm:max-w-56">
      <label htmlFor={id} className={labelClasses}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={cn(fieldClasses(), 'mt-1 h-10')}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
