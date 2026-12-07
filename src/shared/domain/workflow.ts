/**
 * The transition function: given a document, an actor and a request, returns
 * the next document state and the audit payload describing the change.
 *
 * Pure — no I/O, no clock, no mutation — so the server can run it inside a
 * storage transaction and tests can run it without setup.
 */
import type { TransitionedPayload } from './audit.ts';
import {
  getTransition,
  type Actor,
  type DocumentStatus,
  type TransitionAction,
  type WorkflowDocument,
} from './model.ts';
import { decide, type DenialReason } from './policy.ts';

export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export interface TransitionRequest {
  readonly action: TransitionAction;
  /** The version the actor saw; a different current version is a conflict. */
  readonly expectedVersion: number;
  readonly comment?: string | undefined;
}

export type TransitionError =
  | { readonly code: 'version_conflict'; readonly currentVersion: number }
  | { readonly code: 'forbidden'; readonly reason: DenialReason }
  | { readonly code: 'comment_required' };

export interface TransitionOutcome<D extends WorkflowDocument> {
  readonly document: D;
  readonly audit: TransitionedPayload;
}

export function applyTransition<D extends WorkflowDocument>(
  document: D,
  actor: Actor,
  request: TransitionRequest,
  now: string,
): Result<TransitionOutcome<D>, TransitionError> {
  // A stale request is reported first: the actor decided on information that
  // no longer holds, and should look again before anything else is said.
  if (request.expectedVersion !== document.version) {
    return fail({ code: 'version_conflict', currentVersion: document.version });
  }

  const decision = decide(actor, request.action, document);
  if (!decision.allowed) return fail({ code: 'forbidden', reason: decision.reason });

  const transition = getTransition(request.action);
  const comment = normalizeComment(request.comment);
  if (transition.comment === 'required' && comment === null) {
    return fail({ code: 'comment_required' });
  }

  const to: DocumentStatus = transition.to;
  const next: D = {
    ...document,
    status: to,
    version: document.version + 1,
    updatedAt: now,
    publishedAt: to === 'published' ? now : document.publishedAt,
  };

  return {
    ok: true,
    value: {
      document: next,
      audit: {
        type: 'document.transitioned',
        documentId: document.id,
        action: request.action,
        from: document.status,
        to,
        comment,
      },
    },
  };
}

function normalizeComment(comment: string | undefined): string | null {
  const trimmed = comment?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function fail<E>(error: E): { readonly ok: false; readonly error: E } {
  return { ok: false, error };
}
