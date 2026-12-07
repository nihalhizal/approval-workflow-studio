import { Link, useParams } from 'react-router';
import { Avatar } from '@client/components/Avatar';
import { PageHeader } from '@client/components/PageHeader';
import { Badge, StatusBadge } from '@client/components/ui/Badge';
import { buttonClasses } from '@client/components/ui/buttonClasses';
import { ArrowLeftIcon } from '@client/components/ui/icons';
import { EmptyState, ErrorState, LoadingState } from '@client/components/ui/states';
import { ApiError } from '@client/lib/api';
import { formatDateTime } from '@client/lib/format';
import { CATEGORY_LABELS } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useDocument } from './api';

export function DocumentPage() {
  const { id = '' } = useParams();
  const query = useDocument(id);
  const { usersById } = useSession();

  if (query.isPending) {
    return (
      <>
        <BackLink />
        <LoadingState label="Loading document…" rows={2} />
      </>
    );
  }
  if (query.isError) {
    return query.error instanceof ApiError && query.error.code === 'NOT_FOUND' ? (
      <DocumentNotFound />
    ) : (
      <>
        <BackLink />
        <ErrorState
          title="The document could not be loaded"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </>
    );
  }

  const { document } = query.data;
  const author = usersById.get(document.authorId);
  const paragraphs = document.body.split(/\n{2,}/);

  return (
    <article>
      <BackLink />
      <PageHeader
        title={document.title}
        meta={
          <>
            <StatusBadge status={document.status} />
            <span className="text-ink-muted text-sm">{CATEGORY_LABELS[document.category]}</span>
          </>
        }
        description={document.summary || undefined}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="border-border bg-surface rounded-lg border p-5 sm:p-8">
          <div className="max-w-prose space-y-4 leading-relaxed">
            {paragraphs.map((paragraph, index) => (
              <p key={index} className="whitespace-pre-line">
                {paragraph}
              </p>
            ))}
          </div>
        </div>
        <aside aria-label="Document details">
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-ink-muted">Author</dt>
              <dd className="mt-1 flex items-center gap-2 font-medium">
                {author && <Avatar id={author.id} name={author.name} size="sm" />}
                {author?.name ?? document.authorId}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Last updated</dt>
              <dd className="mt-1">
                <time dateTime={document.updatedAt}>{formatDateTime(document.updatedAt)}</time>
              </dd>
            </div>
            {document.publishedAt && (
              <div>
                <dt className="text-ink-muted">Published</dt>
                <dd className="mt-1">
                  <time dateTime={document.publishedAt}>
                    {formatDateTime(document.publishedAt)}
                  </time>
                </dd>
              </div>
            )}
            <div>
              <dt className="text-ink-muted">Revision</dt>
              <dd className="mt-1 tabular-nums">
                {document.revision}{' '}
                <span className="text-ink-muted">(version {document.version})</span>
              </dd>
            </div>
            {document.tags.length > 0 && (
              <div>
                <dt className="text-ink-muted">Tags</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {document.tags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
    </article>
  );
}

function BackLink() {
  return (
    <Link
      to="/"
      className="text-ink-muted hover:text-ink mb-4 inline-flex items-center gap-1.5 text-sm"
    >
      <ArrowLeftIcon />
      Back to inbox
    </Link>
  );
}

function DocumentNotFound() {
  return (
    <>
      <PageHeader title="Document not found" />
      <EmptyState
        title="This document does not exist or you cannot see it"
        action={
          <Link to="/" className={buttonClasses('secondary')}>
            Go to your inbox
          </Link>
        }
      >
        Drafts are visible only to their author and admins. Try switching to another demo user.
      </EmptyState>
    </>
  );
}
