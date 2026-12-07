// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_STATUSES,
  TRANSITIONS,
  TRANSITION_ACTIONS,
  isTransitionAction,
  transitionsFrom,
  type Actor,
  type DocumentStatus,
  type WorkflowDocument,
} from './model.ts';
import { applyTransition, type TransitionRequest } from './workflow.ts';

interface TestDocument extends WorkflowDocument {
  readonly title: string;
}

const author: Actor = { id: 'u-author', roles: ['author'] };
const reviewer: Actor = { id: 'u-reviewer', roles: ['reviewer'] };
const publisher: Actor = { id: 'u-publisher', roles: ['publisher'] };
const admin: Actor = { id: 'u-admin', roles: ['admin'] };

function draft(): TestDocument {
  return {
    id: 'd-1',
    title: 'Remote work policy',
    authorId: author.id,
    status: 'draft',
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: null,
  };
}

function step(
  document: TestDocument,
  actor: Actor,
  request: Omit<TransitionRequest, 'expectedVersion'>,
  now: string,
) {
  const result = applyTransition(
    document,
    actor,
    { ...request, expectedVersion: document.version },
    now,
  );
  if (!result.ok) throw new Error(`Unexpected ${result.error.code}`);
  return result.value;
}

describe('transition table', () => {
  it('reaches every status from draft', () => {
    const reached = new Set<DocumentStatus>(['draft']);
    const queue: DocumentStatus[] = ['draft'];
    for (let status = queue.shift(); status !== undefined; status = queue.shift()) {
      for (const action of transitionsFrom(status)) {
        const to = TRANSITIONS[action].to;
        if (!reached.has(to)) {
          reached.add(to);
          queue.push(to);
        }
      }
    }
    expect([...reached].sort()).toEqual([...DOCUMENT_STATUSES].sort());
  });

  it('ends at archived', () => {
    expect(transitionsFrom('archived')).toEqual([]);
  });

  it('never leaves a status for the same status', () => {
    for (const action of TRANSITION_ACTIONS) {
      expect(TRANSITIONS[action].from).not.toContain(TRANSITIONS[action].to);
    }
  });

  it('recognizes only real actions', () => {
    expect(isTransitionAction('approve')).toBe(true);
    expect(isTransitionAction('toString')).toBe(false);
    expect(isTransitionAction('delete')).toBe(false);
  });
});

describe('applyTransition', () => {
  it('runs the full lifecycle with a change request round', () => {
    let doc = draft();
    const trail: string[] = [];
    const go = (actor: Actor, request: Omit<TransitionRequest, 'expectedVersion'>, now: string) => {
      const outcome = step(doc, actor, request, now);
      trail.push(`${outcome.audit.from}→${outcome.audit.to}`);
      doc = outcome.document;
      return outcome;
    };

    go(author, { action: 'submit' }, '2026-01-02T00:00:00.000Z');
    const changes = go(
      reviewer,
      { action: 'request_changes', comment: '  Add the equipment section.  ' },
      '2026-01-03T00:00:00.000Z',
    );
    go(author, { action: 'resubmit' }, '2026-01-04T00:00:00.000Z');
    go(reviewer, { action: 'approve' }, '2026-01-05T00:00:00.000Z');
    go(publisher, { action: 'publish' }, '2026-01-06T00:00:00.000Z');
    expect(doc.publishedAt).toBe('2026-01-06T00:00:00.000Z');
    go(admin, { action: 'archive' }, '2026-01-07T00:00:00.000Z');

    expect(trail).toEqual([
      'draft→in_review',
      'in_review→changes_requested',
      'changes_requested→in_review',
      'in_review→approved',
      'approved→published',
      'published→archived',
    ]);
    expect(changes.audit.comment).toBe('Add the equipment section.');
    expect(doc).toEqual({
      ...draft(),
      status: 'archived',
      version: 7,
      updatedAt: '2026-01-07T00:00:00.000Z',
      publishedAt: '2026-01-06T00:00:00.000Z',
    });
  });

  it('describes the change in the audit payload', () => {
    const { audit } = step(draft(), author, { action: 'submit' }, '2026-01-02T00:00:00.000Z');
    expect(audit).toEqual({
      type: 'document.transitioned',
      documentId: 'd-1',
      action: 'submit',
      from: 'draft',
      to: 'in_review',
      comment: null,
    });
  });

  it('does not mutate the input document', () => {
    const doc = draft();
    const snapshot = structuredClone(doc);
    step(doc, author, { action: 'submit' }, '2026-01-02T00:00:00.000Z');
    expect(doc).toEqual(snapshot);
  });

  it('reports a stale version as a conflict before checking permissions', () => {
    const result = applyTransition(
      draft(),
      reviewer,
      { action: 'approve', expectedVersion: 0 },
      '2026-01-02T00:00:00.000Z',
    );
    expect(result).toEqual({ ok: false, error: { code: 'version_conflict', currentVersion: 1 } });
  });

  it('refuses forbidden transitions with the policy reason', () => {
    const inReview = step(
      draft(),
      author,
      { action: 'submit' },
      '2026-01-02T00:00:00.000Z',
    ).document;
    const result = applyTransition(
      inReview,
      { id: author.id, roles: ['author', 'reviewer'] },
      { action: 'approve', expectedVersion: inReview.version },
      '2026-01-03T00:00:00.000Z',
    );
    expect(result).toEqual({ ok: false, error: { code: 'forbidden', reason: 'own_document' } });
  });

  it.each([undefined, '', '   \n '])('requires a comment to request changes (%j)', (comment) => {
    const inReview = step(
      draft(),
      author,
      { action: 'submit' },
      '2026-01-02T00:00:00.000Z',
    ).document;
    const result = applyTransition(
      inReview,
      reviewer,
      { action: 'request_changes', expectedVersion: inReview.version, comment },
      '2026-01-03T00:00:00.000Z',
    );
    expect(result).toEqual({ ok: false, error: { code: 'comment_required' } });
  });
});
