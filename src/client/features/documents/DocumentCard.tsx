import { Link } from 'react-router';
import type { DocumentSummary } from '@shared/api';
import { availableTasks } from '@shared/domain/policy';
import { Avatar } from '@client/components/Avatar';
import { Badge, StatusBadge } from '@client/components/ui/Badge';
import { ChevronRightIcon } from '@client/components/ui/icons';
import { formatDateTime, formatRelative } from '@client/lib/format';
import { CATEGORY_LABELS, TASK_LABELS } from '@client/lib/labels';
import { useSession } from '@client/session/session';

/** One document in a list. The whole card is a link; the title is its accessible name. */
export function DocumentCard({ document }: { document: DocumentSummary }) {
  const { currentUser, usersById } = useSession();
  const author = usersById.get(document.authorId);
  const task = availableTasks(currentUser, document)[0];

  return (
    <li className="border-border bg-surface hover:border-border-strong relative rounded-lg border p-4 transition-colors">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={document.status} />
            {task && <Badge tone="info">{TASK_LABELS[task]}</Badge>}
            <span className="text-ink-muted text-xs">{CATEGORY_LABELS[document.category]}</span>
          </div>
          <h3 className="mt-2 font-semibold">
            <Link
              to={`/documents/${document.id}`}
              className="after:absolute after:inset-0 after:rounded-lg hover:underline"
            >
              {document.title}
            </Link>
          </h3>
          {document.summary && (
            <p className="text-ink-muted mt-1 line-clamp-2 text-sm">{document.summary}</p>
          )}
          <p className="text-ink-muted mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {author && (
              <span className="flex items-center gap-1.5">
                <Avatar id={author.id} name={author.name} size="sm" />
                {author.name}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Updated{' '}
              <time dateTime={document.updatedAt} title={formatDateTime(document.updatedAt)}>
                {formatRelative(document.updatedAt)}
              </time>
            </span>
          </p>
        </div>
        <ChevronRightIcon className="text-ink-subtle mt-1 shrink-0" />
      </div>
    </li>
  );
}
