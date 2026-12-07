import { useEffect, useEffectEvent, useId, useState, type SubmitEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DOCUMENT_SORTS } from '@shared/api';
import { DOCUMENT_STATUSES, type DocumentStatus } from '@shared/domain/model';
import { decideCapability, hasRole } from '@shared/domain/policy';
import { CATEGORIES } from '@shared/documents';
import {
  documentListSearchParams,
  parseDocumentListParams,
  type DocumentListQuery,
} from '@shared/queries';
import { PageHeader } from '@client/components/PageHeader';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  SearchIcon,
} from '@client/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@client/components/ui/states';
import { cn } from '@client/lib/cn';
import { CATEGORY_LABELS, SORT_LABELS, STATUS_META } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useDocumentList } from './api';
import { DocumentCard } from './DocumentCard';

/** Small enough that the seed data already spans two pages. */
export const LIST_PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;

const DEFAULT_QUERY: DocumentListQuery = {
  statuses: [],
  search: '',
  category: null,
  mine: false,
  actionable: false,
  sort: 'updated_desc',
  page: 1,
  pageSize: LIST_PAGE_SIZE,
};

/** The URL is the state: filters survive reloads, can be shared and work with Back. */
function readQuery(params: URLSearchParams): DocumentListQuery {
  const parsed = parseDocumentListParams(params);
  // A hand-edited, invalid URL shows the unfiltered list rather than an error.
  return parsed.success ? { ...parsed.query, pageSize: LIST_PAGE_SIZE } : DEFAULT_QUERY;
}

function toSearch(query: DocumentListQuery): string {
  // The page size is fixed by this page, so it never goes into the URL.
  const { statuses, search: text, category, mine, actionable, sort, page } = query;
  const search = documentListSearchParams({
    statuses,
    search: text,
    category,
    mine,
    actionable,
    sort,
    page,
  }).toString();
  return search ? `?${search}` : '';
}

export function DocumentListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = readQuery(searchParams);
  const list = useDocumentList(query, { keepPrevious: true });
  const { currentUser } = useSession();
  const canCreate = decideCapability(currentUser, 'create_document').allowed;

  const update = (change: Partial<DocumentListQuery>, { replace = false } = {}) => {
    // Any filter change starts again at the first page.
    const next = { ...query, page: 1, ...change };
    setSearchParams(toSearch(next), { replace, preventScrollReset: true });
  };

  const filtered =
    query.statuses.length > 0 || query.search !== '' || query.category !== null || query.mine;

  return (
    <>
      <PageHeader
        title="Documents"
        description="Every document you can see in the Kestrel Works content studio."
        actions={
          canCreate && (
            <Link to="/documents/new" className={buttonClasses('primary')}>
              <PlusIcon />
              New document
            </Link>
          )
        }
      />

      <div className="border-border bg-surface mb-4 grid grid-cols-2 gap-3 rounded-lg border p-4 sm:gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <SearchField
          value={query.search}
          onSearch={(search, replace) => {
            update({ search }, { replace });
          }}
        />
        <SelectField
          label="Category"
          value={query.category ?? ''}
          onChange={(value) => {
            update({ category: CATEGORIES.find((category) => category === value) ?? null });
          }}
          options={[
            { value: '', label: 'All categories' },
            ...CATEGORIES.map((category) => ({
              value: category,
              label: CATEGORY_LABELS[category],
            })),
          ]}
        />
        <SelectField
          label="Sort by"
          value={query.sort}
          onChange={(value) => {
            const sort = DOCUMENT_SORTS.find((candidate) => candidate === value);
            if (sort) update({ sort });
          }}
          options={DOCUMENT_SORTS.map((sort) => ({
            value: sort,
            label: SORT_LABELS[sort],
          }))}
        />
        {hasRole(currentUser, 'author') && (
          <label className="col-span-2 flex items-center gap-2 text-sm lg:col-span-3">
            <input
              type="checkbox"
              className="accent-accent size-4"
              checked={query.mine}
              onChange={(event) => {
                update({ mine: event.target.checked });
              }}
            />
            Only documents I wrote
          </label>
        )}
      </div>

      <StatusFilter query={query} counts={list.data?.statusCounts} />

      {list.isPending ? (
        <LoadingState label="Loading documents…" rows={4} />
      ) : list.isError ? (
        <ErrorState
          title="Documents could not be loaded"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <Results
          data={list.data}
          query={query}
          filtered={filtered}
          updating={list.isPlaceholderData}
        />
      )}
    </>
  );
}

function Results({
  data,
  query,
  filtered,
  updating,
}: {
  data: NonNullable<ReturnType<typeof useDocumentList>['data']>;
  query: DocumentListQuery;
  filtered: boolean;
  updating: boolean;
}) {
  const { items, total, page, pageSize } = data;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = (page - 1) * pageSize + 1;
  const last = first + items.length - 1;

  let summary: string;
  if (total === 0) summary = filtered ? 'No documents match these filters.' : 'No documents yet.';
  else if (items.length === 0) summary = `Page ${page} has no documents.`;
  else summary = `Showing ${first}–${last} of ${total} ${total === 1 ? 'document' : 'documents'}.`;

  return (
    <div aria-busy={updating} className={cn('transition-opacity', updating && 'opacity-60')}>
      {/* Announced when filters change the result. */}
      <p role="status" className="text-ink-muted mb-3 text-sm">
        {summary}
      </p>

      {total === 0 ? (
        <EmptyState
          title={filtered ? 'Nothing matches' : 'No documents yet'}
          action={
            filtered && (
              <Link to="/documents" className={buttonClasses('secondary')}>
                Clear filters
              </Link>
            )
          }
        >
          {filtered
            ? 'Try a different search or remove a filter.'
            : 'Documents you can see will appear here.'}
        </EmptyState>
      ) : items.length === 0 ? (
        <EmptyState
          title="This page is empty"
          action={
            <Link to={toSearch({ ...query, page: 1 })} className={buttonClasses('secondary')}>
              Go to the first page
            </Link>
          }
        />
      ) : (
        <ul aria-label="Results" className="grid gap-3">
          {items.map((document) => (
            <DocumentCard key={document.id} document={document} />
          ))}
        </ul>
      )}

      {pageCount > 1 && items.length > 0 && (
        <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-4">
          <PageLink query={query} page={page - 1} disabled={page <= 1} direction="previous" />
          <span className="text-ink-muted text-sm tabular-nums">
            Page {page} of {pageCount}
          </span>
          <PageLink query={query} page={page + 1} disabled={page >= pageCount} direction="next" />
        </nav>
      )}
    </div>
  );
}

function PageLink({
  query,
  page,
  disabled,
  direction,
}: {
  query: DocumentListQuery;
  page: number;
  disabled: boolean;
  direction: 'previous' | 'next';
}) {
  const content =
    direction === 'previous' ? (
      <>
        <ChevronLeftIcon />
        Previous
      </>
    ) : (
      <>
        Next
        <ChevronRightIcon />
      </>
    );
  if (disabled) {
    // Not a link: there is nowhere to go. Kept in place so the layout does not jump.
    return (
      <span
        aria-hidden="true"
        className={cn(
          buttonClasses('secondary', 'sm'),
          'text-ink-muted bg-surface-muted border-border hover:bg-surface-muted',
        )}
      >
        {content}
      </span>
    );
  }
  return (
    <Link
      to={toSearch({ ...query, page })}
      className={buttonClasses('secondary', 'sm')}
      aria-label={`${direction === 'previous' ? 'Previous' : 'Next'} page, page ${page}`}
    >
      {content}
    </Link>
  );
}

/** Status tabs with counts. The counts follow the other filters, not the status one. */
function StatusFilter({
  query,
  counts,
}: {
  query: DocumentListQuery;
  counts: Record<DocumentStatus, number> | undefined;
}) {
  const selected = query.statuses.length === 1 ? query.statuses[0] : undefined;
  const all = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : undefined;
  const options: { status: DocumentStatus | null; label: string; count: number | undefined }[] = [
    { status: null, label: 'All', count: all },
    ...DOCUMENT_STATUSES.map((status) => ({
      status,
      label: STATUS_META[status].label,
      count: counts?.[status],
    })),
  ];

  return (
    <nav aria-label="Filter by status" className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-1.5">
        {options.map(({ status, label, count }) => {
          const active = status === null ? query.statuses.length === 0 : selected === status;
          return (
            <li key={status ?? 'all'}>
              <Link
                to={toSearch({ ...query, statuses: status ? [status] : [], page: 1 })}
                preventScrollReset
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap',
                  active
                    ? 'border-accent bg-accent-soft text-accent-strong'
                    : 'border-border bg-surface text-ink-muted hover:text-ink hover:border-border-strong',
                )}
              >
                {label}
                {count !== undefined && (
                  <span className="tabular-nums">
                    <span className="sr-only">, </span>
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Searches as you type (after a short pause) and immediately on Enter. Typing
 * replaces the history entry, so Back does not step through every keystroke.
 */
function SearchField({
  value,
  onSearch,
}: {
  value: string;
  onSearch: (search: string, replace: boolean) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // The URL changed from elsewhere (Clear filters, Back): show what it says.
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }

  // The latest callback, without restarting the pause on every parent render.
  const search = useEffectEvent((next: string) => {
    onSearch(next, true);
  });
  useEffect(() => {
    const next = text.trim();
    if (next === value) return;
    const timer = setTimeout(() => {
      search(next);
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value]);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = text.trim();
    if (next !== value) onSearch(next, false);
  };

  return (
    <form role="search" onSubmit={submit} className="col-span-2 lg:col-span-1">
      <label htmlFor={id} className={labelClasses}>
        Search
      </label>
      <div className="relative mt-1">
        <SearchIcon className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
        <input
          id={id}
          type="search"
          value={text}
          maxLength={100}
          placeholder="Title, summary, text or tag"
          onChange={(event) => {
            setText(event.target.value);
          }}
          className={cn(fieldClasses(), 'h-10 pl-9')}
        />
      </div>
    </form>
  );
}

function SelectField({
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
    <div className="min-w-0">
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
