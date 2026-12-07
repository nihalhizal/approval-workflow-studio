import * as Dialog from '@radix-ui/react-dialog';
import { useId, useRef, useState, type SubmitEvent } from 'react';
import {
  TASK_ACTIONS,
  getTransition,
  transitionsFrom,
  type TransitionAction,
} from '@shared/domain/model';
import { decide, describeDenial } from '@shared/domain/policy';
import { LIMITS, type DocumentRecord } from '@shared/documents';
import { useAnnounce } from '@client/app/announcer';
import { Button } from '@client/components/ui/Button';
import { useDialogFocusReturn } from '@client/components/ui/dialogFocus';
import { fieldClasses, labelClasses } from '@client/components/ui/fieldClasses';
import { AlertIcon } from '@client/components/ui/icons';
import { ApiError, errorMessage } from '@client/lib/api';
import { cn } from '@client/lib/cn';
import { STATUS_NEXT_STEP, TRANSITION_COPY, actionLabel } from '@client/lib/labels';
import { useSession } from '@client/session/session';
import { useRefreshPersonaData, useTransition } from './api';

/**
 * The workflow steps possible from the document's status: the ones this
 * persona may take as buttons, the others with the policy's reason. The
 * server checks every step again; this only decides what to offer.
 */
export function WorkflowPanel({ document }: { document: DocumentRecord }) {
  const { currentUser } = useSession();
  const [action, setAction] = useState<TransitionAction | null>(null);
  const focusReturn = useDialogFocusReturn();

  const steps = transitionsFrom(document.status).map((step) => ({
    action: step,
    decision: decide(currentUser, step, document),
  }));
  const allowed = steps.filter((step) => step.decision.allowed);
  const denied = steps.filter((step) => !step.decision.allowed);
  // The step someone is waiting for is the primary button; withdraw and archive are not.
  const primary = allowed.find((step) => TASK_ACTIONS.includes(step.action))?.action;

  return (
    <section
      aria-labelledby="workflow-heading"
      className="border-border bg-surface mb-6 rounded-lg border p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="workflow-heading" className="font-semibold">
            Next step
          </h2>
          <p className="text-ink-muted mt-1 text-sm">{STATUS_NEXT_STEP[document.status]}</p>
        </div>
        {allowed.length > 0 && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {allowed.map((step) => (
              <Button
                key={step.action}
                variant={step.action === primary ? 'primary' : 'secondary'}
                onClick={() => {
                  setAction(step.action);
                }}
              >
                {actionLabel(step.action)}
              </Button>
            ))}
          </div>
        )}
      </div>

      {steps.length > 0 && allowed.length === 0 && (
        <p className="mt-3 text-sm">There is nothing for you to do on this document right now.</p>
      )}
      {denied.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="text-ink-muted hover:text-ink cursor-pointer">
            {allowed.length > 0 ? 'Other steps you cannot take' : 'Why can’t I do more?'}
          </summary>
          <ul className="mt-2 space-y-1">
            {denied.map((step) => (
              <li key={step.action}>
                <span className="font-medium">{actionLabel(step.action)}:</span>{' '}
                {describeDenial(step.decision)}
              </li>
            ))}
          </ul>
        </details>
      )}

      <Dialog.Root
        open={action !== null}
        onOpenChange={(open) => {
          if (!open) setAction(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
          <Dialog.Content
            {...focusReturn}
            className="bg-surface fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl p-6 shadow-xl"
          >
            {action && (
              <TransitionForm
                document={document}
                action={action}
                onDone={() => {
                  setAction(null);
                }}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

/** One workflow step with its comment. Mounted per opening, so state starts fresh. */
function TransitionForm({
  document,
  action,
  onDone,
}: {
  document: DocumentRecord;
  action: TransitionAction;
  onDone: () => void;
}) {
  const definition = getTransition(action);
  const required = definition.comment === 'required';
  const copy = TRANSITION_COPY[action];
  const transition = useTransition(document.id);
  const refresh = useRefreshPersonaData();
  const announce = useAnnounce();
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = comment.trim();
    if (required && text === '') {
      setCommentError('Say what needs to change. The author will see this comment.');
      commentRef.current?.focus();
      return;
    }
    setFailure(null);
    transition.mutate(
      {
        action,
        expectedVersion: document.version,
        ...(text === '' ? {} : { comment: text }),
      },
      {
        onSuccess: () => {
          announce(copy.done);
          onDone();
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') setConflict(true);
          else if (error instanceof ApiError && error.code === 'COMMENT_REQUIRED') {
            setCommentError(error.message);
            commentRef.current?.focus();
          } else setFailure(error);
        },
      },
    );
  };

  const errorId = `${id}-error`;
  return (
    <form noValidate onSubmit={submit}>
      <Dialog.Title className="text-lg font-semibold">{definition.label}</Dialog.Title>
      <Dialog.Description className="text-ink-muted mt-2 text-sm">
        <span className="text-ink font-medium">{document.title}</span>. {copy.explain}
      </Dialog.Description>

      {conflict ? (
        <div
          role="alert"
          className="border-warning/40 bg-warning-soft mt-4 rounded-lg border p-4 text-sm"
        >
          <p className="font-semibold">This document changed while you were looking at it</p>
          <p className="mt-1">
            Someone else has worked on it since you opened it. Look at the latest version before you
            decide.
          </p>
          <Button
            size="sm"
            className="mt-3"
            onClick={() => {
              void refresh();
              onDone();
            }}
          >
            Show the latest version
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-4">
            <label htmlFor={id} className={labelClasses}>
              Comment{' '}
              <span className="text-ink-muted font-normal">
                {required ? '(required)' : '(optional)'}
              </span>
            </label>
            <textarea
              ref={commentRef}
              id={id}
              value={comment}
              rows={4}
              maxLength={LIMITS.commentMax}
              aria-invalid={commentError !== null}
              aria-required={required || undefined}
              aria-describedby={commentError ? errorId : undefined}
              onChange={(event) => {
                setComment(event.target.value);
                setCommentError(null);
              }}
              className={cn(fieldClasses(commentError !== null), 'mt-1.5 resize-y py-2')}
            />
            {commentError && (
              <p id={errorId} className="text-danger mt-1.5 flex items-center gap-1.5 text-sm">
                <AlertIcon className="shrink-0" />
                {commentError}
              </p>
            )}
          </div>
          {failure !== null && (
            <p role="alert" className="text-danger mt-3 text-sm">
              {errorMessage(failure)}
            </p>
          )}
        </>
      )}

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Dialog.Close asChild>
          <Button disabled={transition.isPending}>{conflict ? 'Close' : 'Cancel'}</Button>
        </Dialog.Close>
        {!conflict && (
          <Button type="submit" variant="primary" disabled={transition.isPending}>
            {transition.isPending ? 'Working…' : definition.label}
          </Button>
        )}
      </div>
    </form>
  );
}
