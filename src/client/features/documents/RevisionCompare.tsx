import { useId, useState, type ReactNode } from 'react';
import type { Revision } from '@shared/documents';
import { Badge } from '@client/components/ui/Badge';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import { ErrorState, LoadingState } from '@client/components/ui/states';
import { cn } from '@client/lib/cn';
import { diffWords, hasChanges, type DiffOp } from '@client/lib/diff';
import { formatDate } from '@client/lib/format';
import { CATEGORY_LABELS } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useRevisions } from './api';

/** Compares two saved revisions of the content, field by field, with a word-level diff. */
export function RevisionCompare({ documentId }: { documentId: string }) {
  const revisions = useRevisions(documentId);

  let content: ReactNode;
  if (revisions.isPending) content = <LoadingState label="Loading revisions…" rows={1} />;
  else if (revisions.isError) {
    content = (
      <ErrorState
        title="Revisions could not be loaded"
        error={revisions.error}
        onRetry={() => void revisions.refetch()}
      />
    );
  } else if (revisions.data.items.length < 2) {
    content = (
      <p className="text-ink-muted text-sm">
        There is one revision so far. When the author saves changes, you can compare revisions here.
      </p>
    );
  } else {
    // Keyed by the newest revision, so a new save starts from the latest pair again.
    content = <Comparison key={revisions.data.items.length} revisions={revisions.data.items} />;
  }

  return (
    <section aria-labelledby="revisions-heading" className="mt-10">
      <h2 id="revisions-heading" className="mb-4 text-lg font-semibold">
        Compare revisions
      </h2>
      {content}
    </section>
  );
}

function Comparison({ revisions }: { revisions: readonly Revision[] }) {
  const latest = revisions.length;
  const [from, setFrom] = useState(latest - 1);
  const [to, setTo] = useState(latest);
  const before = revisions.find((revision) => revision.revision === from);
  const after = revisions.find((revision) => revision.revision === to);

  return (
    <div className="border-border bg-surface rounded-lg border p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <RevisionSelect label="From" value={from} onChange={setFrom} revisions={revisions} />
        <RevisionSelect label="To" value={to} onChange={setTo} revisions={revisions} />
      </div>
      <div className="mt-5">
        {before && after && from !== to ? (
          <Changes before={before} after={after} />
        ) : (
          <p role="status" className="text-ink-muted text-sm">
            Choose two different revisions to compare.
          </p>
        )}
      </div>
    </div>
  );
}

function RevisionSelect({
  label,
  value,
  onChange,
  revisions,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  revisions: readonly Revision[];
}) {
  const id = useId();
  const { usersById } = useSession();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClasses}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        className={cn(fieldClasses(), 'mt-1 h-10')}
      >
        {revisions.map((revision) => (
          <option key={revision.revision} value={revision.revision}>
            Revision {revision.revision} ·{' '}
            {usersById.get(revision.authorId)?.name ?? revision.authorId} ·{' '}
            {formatDate(revision.createdAt)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Changes({ before, after }: { before: Revision; after: Revision }) {
  const title = diffWords(before.title, after.title);
  const summary = diffWords(before.summary, after.summary);
  const body = diffWords(before.body, after.body);
  const removedTags = before.tags.filter((tag) => !after.tags.includes(tag));
  const addedTags = after.tags.filter((tag) => !before.tags.includes(tag));
  const categoryChanged = before.category !== after.category;

  const rows: { label: string; content: ReactNode }[] = [];
  if (hasChanges(title)) rows.push({ label: 'Title', content: <DiffText ops={title} /> });
  if (categoryChanged) {
    rows.push({
      label: 'Category',
      content: (
        <p className="text-sm">
          {CATEGORY_LABELS[before.category]} <span aria-hidden="true">→</span>
          <span className="sr-only">changed to</span> {CATEGORY_LABELS[after.category]}
        </p>
      ),
    });
  }
  if (removedTags.length > 0 || addedTags.length > 0) {
    rows.push({
      label: 'Tags',
      content: (
        <div className="flex flex-wrap gap-1.5 text-sm">
          {removedTags.map((tag) => (
            <Badge key={`-${tag}`} className="line-through">
              <span className="sr-only">Removed: </span>
              {tag}
            </Badge>
          ))}
          {addedTags.map((tag) => (
            <Badge key={`+${tag}`} tone="success">
              <span className="sr-only">Added: </span>
              {tag}
            </Badge>
          ))}
        </div>
      ),
    });
  }
  if (hasChanges(summary)) rows.push({ label: 'Summary', content: <DiffText ops={summary} /> });
  if (hasChanges(body)) rows.push({ label: 'Text', content: <DiffText ops={body} /> });

  if (rows.length === 0) {
    return (
      <p role="status" className="text-ink-muted text-sm">
        The content is the same in both revisions.
      </p>
    );
  }

  return (
    <>
      {/* Only this short summary is announced when the selection changes, not the whole diff. */}
      <p role="status" className="mb-1 text-sm font-medium">
        Revision {before.revision} → {after.revision}: {rows.length}{' '}
        {rows.length === 1 ? 'field' : 'fields'} changed (
        {rows.map((row) => row.label.toLowerCase()).join(', ')}).
      </p>
      <p className="text-ink-muted mb-4 text-sm">
        Removed text is <del className="bg-danger-soft text-ink">struck through</del>, added text is{' '}
        <ins className="bg-success-soft text-ink">underlined</ins>.
      </p>
      <dl className="space-y-5">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-ink-muted mb-1 text-sm font-medium">{row.label}</dt>
            <dd>{row.content}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/**
 * Inline diff. Colour is not the only cue: removals are struck through and
 * additions underlined, and screen readers hear "removed" / "added".
 */
function DiffText({ ops }: { ops: readonly DiffOp[] }) {
  return (
    <p className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap">
      {ops.map((op, index) =>
        op.type === 'equal' ? (
          <span key={index}>{op.text}</span>
        ) : op.type === 'delete' ? (
          <del key={index} className="bg-danger-soft text-ink rounded-sm">
            <span className="sr-only">[removed: </span>
            {op.text}
            <span className="sr-only">]</span>
          </del>
        ) : (
          <ins key={index} className="bg-success-soft text-ink rounded-sm">
            <span className="sr-only">[added: </span>
            {op.text}
            <span className="sr-only">]</span>
          </ins>
        ),
      )}
    </p>
  );
}
