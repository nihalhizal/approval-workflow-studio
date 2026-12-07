import { useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import type { AuditEvent } from '@shared/domain/audit';
import { decide, describeDenial } from '@shared/domain/policy';
import { LIMITS, type Comment, type DocumentRecord } from '@shared/documents';
import { useAnnounce } from '@client/app/announcer';
import { Avatar } from '@client/components/Avatar';
import { StatusBadge } from '@client/components/ui/Badge';
import { Button } from '@client/components/ui/Button';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import { AlertIcon } from '@client/components/ui/icons';
import { ErrorState, LoadingState } from '@client/components/ui/states';
import { errorMessage } from '@client/lib/api';
import { cn } from '@client/lib/cn';
import { formatDateTime, formatRelative } from '@client/lib/format';
import { TRANSITION_COPY } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useActivity, useAddComment, useComments } from './api';

/**
 * The document's history — creation, saved revisions, workflow steps with
 * their comments, and discussion — read from its audit events, oldest first,
 * with the comment box at the end.
 */
export function ActivityFeed({ document }: { document: DocumentRecord }) {
  const activity = useActivity(document.id);
  const comments = useComments(document.id);

  let content: ReactNode;
  if (activity.isPending || comments.isPending) {
    content = <LoadingState label="Loading activity…" rows={2} />;
  } else if (activity.isError || comments.isError) {
    content = (
      <ErrorState
        title="The activity could not be loaded"
        error={activity.error ?? comments.error}
        onRetry={() => {
          void activity.refetch();
          void comments.refetch();
        }}
      />
    );
  } else {
    const byId = new Map(comments.data.items.map((comment) => [comment.id, comment]));
    content = (
      <ol className="space-y-4">
        {activity.data.items.map((event) => (
          <ActivityItem key={event.seq} event={event} comments={byId} />
        ))}
      </ol>
    );
  }

  return (
    <section aria-labelledby="activity-heading" className="mt-10">
      <h2 id="activity-heading" className="mb-4 text-lg font-semibold">
        Activity
      </h2>
      {content}
      <CommentForm document={document} />
    </section>
  );
}

function ActivityItem({
  event,
  comments,
}: {
  event: AuditEvent;
  comments: ReadonlyMap<string, Comment>;
}) {
  const { usersById } = useSession();
  const actor = usersById.get(event.actorId);
  const name = actor?.name ?? event.actorId;
  const { payload } = event;

  let summary: ReactNode;
  let body: string | null = null;
  switch (payload.type) {
    case 'document.created':
      summary = 'created the document';
      break;
    case 'document.updated':
      summary = `saved revision ${payload.revision}`;
      break;
    case 'document.transitioned':
      summary = (
        <>
          {TRANSITION_COPY[payload.action].past}
          <span className="sr-only">, status now</span> <StatusBadge status={payload.to} />
        </>
      );
      body = payload.comment;
      break;
    case 'comment.added':
      summary = 'commented';
      body = comments.get(payload.commentId)?.body ?? null;
      break;
    case 'user.roles_changed':
      // Not about a document; never in a document's activity.
      return null;
  }

  return (
    <li className="flex gap-3">
      {actor ? (
        <Avatar id={actor.id} name={actor.name} />
      ) : (
        <span aria-hidden="true" className="size-8" />
      )}
      <div className="min-w-0 flex-1 pt-1">
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
          <span className="font-medium">{name}</span>
          {summary}
          <span className="text-ink-muted">
            ·{' '}
            <time dateTime={event.at} title={formatDateTime(event.at)}>
              {formatRelative(event.at)}
            </time>
          </span>
        </p>
        {body && (
          <p className="border-border bg-surface mt-2 rounded-lg border px-4 py-3 text-sm whitespace-pre-line">
            {body}
          </p>
        )}
      </div>
    </li>
  );
}

function CommentForm({ document }: { document: DocumentRecord }) {
  const { currentUser } = useSession();
  const addComment = useAddComment(document.id);
  const announce = useAnnounce();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const decision = decide(currentUser, 'comment', document);

  if (!decision.allowed) {
    return (
      <p className="border-border text-ink-muted mt-6 rounded-lg border border-dashed px-4 py-3 text-sm">
        {document.status === 'archived'
          ? 'Archived documents take no more comments.'
          : `You cannot comment. ${describeDenial(decision) ?? ''} Read-only users can follow the discussion.`}
      </p>
    );
  }

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = text.trim();
    if (body === '') {
      setError('Write a comment first.');
      textareaRef.current?.focus();
      return;
    }
    addComment.mutate(body, {
      onSuccess: () => {
        setText('');
        announce('Comment added.');
      },
      onError: (failure) => {
        setError(errorMessage(failure));
        textareaRef.current?.focus();
      },
    });
  };

  const errorId = `${id}-error`;
  return (
    <form noValidate onSubmit={submit} className="mt-6">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className={labelClasses}>
          Add a comment
        </label>
        <span className="text-ink-muted text-xs tabular-nums">
          {text.length.toLocaleString('en')} / {LIMITS.commentMax.toLocaleString('en')}
        </span>
      </div>
      <textarea
        ref={textareaRef}
        id={id}
        value={text}
        rows={3}
        maxLength={LIMITS.commentMax}
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        className={cn(fieldClasses(error !== null), 'mt-1.5 resize-y py-2')}
      />
      {error && (
        <p id={errorId} className="text-danger mt-1.5 flex items-center gap-1.5 text-sm">
          <AlertIcon className="shrink-0" />
          {error}
        </p>
      )}
      <div className="mt-3 flex justify-end">
        <Button type="submit" variant="primary" disabled={addComment.isPending}>
          {addComment.isPending ? 'Posting…' : 'Comment'}
        </Button>
      </div>
    </form>
  );
}
