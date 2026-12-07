// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_STATUSES,
  ROLES,
  TRANSITION_ACTIONS,
  type Actor,
  type DocumentStatus,
  type WorkflowDocument,
} from './model.ts';
import {
  availableTasks,
  decide,
  decideCapability,
  describeDenial,
  validateRoleChange,
  type DenialReason,
  type DocumentAction,
} from './policy.ts';

const OWNER_ID = 'u-owner';

const ACTORS = {
  ownerAuthor: { id: OWNER_ID, roles: ['author'] },
  // The author also holds every other role: separation of duties must still apply.
  ownerAllRoles: { id: OWNER_ID, roles: [...ROLES] },
  otherAuthor: { id: 'u-author', roles: ['author'] },
  reviewer: { id: 'u-reviewer', roles: ['reviewer'] },
  publisher: { id: 'u-publisher', roles: ['publisher'] },
  admin: { id: 'u-admin', roles: ['admin'] },
  noRoles: { id: 'u-none', roles: [] },
} as const satisfies Record<string, Actor>;

type ActorKey = keyof typeof ACTORS;
const ACTOR_KEYS = Object.keys(ACTORS) as ActorKey[];
const ACTIONS: DocumentAction[] = ['view', 'edit', 'comment', ...TRANSITION_ACTIONS];
const NON_DRAFT = DOCUMENT_STATUSES.filter((status) => status !== 'draft');

function doc(status: DocumentStatus): WorkflowDocument {
  return {
    id: 'd-1',
    authorId: OWNER_ID,
    status,
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    publishedAt: null,
  };
}

/**
 * The complete list of allowed (actor, action, status) combinations. Every
 * combination not listed here must be denied — the test checks all of them.
 */
const ALLOWED = new Set<string>();
function allow(actors: ActorKey[], action: DocumentAction, statuses: readonly DocumentStatus[]) {
  for (const actor of actors)
    for (const status of statuses) ALLOWED.add(`${actor} ${action} ${status}`);
}
const everyone = ACTOR_KEYS;
const withAnyRole = ACTOR_KEYS.filter((key) => key !== 'noRoles');
const owners: ActorKey[] = ['ownerAuthor', 'ownerAllRoles'];

allow(['ownerAuthor', 'ownerAllRoles', 'admin'], 'view', ['draft']);
allow(everyone, 'view', NON_DRAFT);
allow(owners, 'edit', ['draft', 'changes_requested']);
allow(['ownerAuthor', 'ownerAllRoles', 'admin'], 'comment', ['draft']);
allow(withAnyRole, 'comment', ['in_review', 'changes_requested', 'approved', 'published']);
allow(owners, 'submit', ['draft']);
allow(owners, 'withdraw', ['in_review']);
allow(['reviewer'], 'request_changes', ['in_review']);
allow(['reviewer'], 'approve', ['in_review']);
allow(owners, 'resubmit', ['changes_requested']);
allow(['publisher'], 'publish', ['approved']);
allow(['admin', 'ownerAllRoles'], 'archive', ['published']);

describe('decide — full permission matrix', () => {
  const cases = ACTOR_KEYS.flatMap((actor) =>
    ACTIONS.flatMap((action) => DOCUMENT_STATUSES.map((status) => ({ actor, action, status }))),
  );

  it('covers every actor, action and status', () => {
    expect(cases).toHaveLength(ACTOR_KEYS.length * ACTIONS.length * DOCUMENT_STATUSES.length);
  });

  it.each(cases)('$actor · $action · $status', ({ actor, action, status }) => {
    const expected = ALLOWED.has(`${actor} ${action} ${status}`);
    expect(decide(ACTORS[actor], action, doc(status)).allowed).toBe(expected);
  });
});

describe('decide — denial reasons', () => {
  const reasons: [ActorKey, DocumentAction, DocumentStatus, DenialReason][] = [
    ['reviewer', 'view', 'draft', 'not_visible'],
    ['reviewer', 'approve', 'draft', 'not_visible'],
    ['reviewer', 'approve', 'approved', 'invalid_status'],
    ['otherAuthor', 'approve', 'in_review', 'missing_role'],
    ['ownerAllRoles', 'approve', 'in_review', 'own_document'],
    ['ownerAllRoles', 'request_changes', 'in_review', 'own_document'],
    ['ownerAllRoles', 'publish', 'approved', 'own_document'],
    ['otherAuthor', 'withdraw', 'in_review', 'not_owner'],
    ['otherAuthor', 'edit', 'changes_requested', 'not_owner'],
    ['ownerAuthor', 'edit', 'in_review', 'invalid_status'],
    ['admin', 'comment', 'archived', 'invalid_status'],
    ['noRoles', 'comment', 'published', 'missing_role'],
  ];

  it.each(reasons)('%s · %s · %s → %s', (actor, action, status, reason) => {
    expect(decide(ACTORS[actor], action, doc(status))).toMatchObject({ allowed: false, reason });
  });

  it('names the role that is missing', () => {
    expect(decide(ACTORS.otherAuthor, 'publish', doc('approved'))).toEqual({
      allowed: false,
      reason: 'missing_role',
      requiredRole: 'publisher',
    });
  });

  it('explains every denial reason in a sentence', () => {
    const messages = reasons.map(([actor, action, status]) =>
      describeDenial(decide(ACTORS[actor], action, doc(status))),
    );
    for (const message of messages) expect(message).toMatch(/\.$/);
    expect(describeDenial(decide(ACTORS.reviewer, 'approve', doc('in_review')))).toBeNull();
    expect(describeDenial(decide(ACTORS.otherAuthor, 'publish', doc('approved')))).toBe(
      'You need the Publisher role to do this.',
    );
  });
});

describe('decideCapability', () => {
  it.each([
    ['create_document', 'otherAuthor', true],
    ['create_document', 'reviewer', false],
    ['manage_roles', 'admin', true],
    ['manage_roles', 'publisher', false],
    ['view_audit_log', 'admin', true],
    ['view_audit_log', 'ownerAuthor', false],
  ] as const)('%s for %s → %s', (capability, actor, allowed) => {
    expect(decideCapability(ACTORS[actor], capability).allowed).toBe(allowed);
  });
});

describe('availableTasks', () => {
  it('lists work someone is waiting for, not withdrawing or archiving', () => {
    expect(availableTasks(ACTORS.ownerAuthor, doc('draft'))).toEqual(['submit']);
    expect(availableTasks(ACTORS.ownerAuthor, doc('in_review'))).toEqual([]);
    expect(availableTasks(ACTORS.reviewer, doc('in_review'))).toEqual([
      'request_changes',
      'approve',
    ]);
    expect(availableTasks(ACTORS.publisher, doc('approved'))).toEqual(['publish']);
    expect(availableTasks(ACTORS.admin, doc('published'))).toEqual([]);
    expect(availableTasks(ACTORS.ownerAllRoles, doc('in_review'))).toEqual([]);
  });
});

describe('validateRoleChange', () => {
  const users: Actor[] = [
    { id: 'a1', roles: ['admin'] },
    { id: 'a2', roles: ['admin', 'reviewer'] },
    { id: 'r1', roles: ['reviewer'] },
  ];

  it('allows removing admin while another admin remains', () => {
    expect(validateRoleChange(users, 'a1', ['reviewer'])).toBeNull();
  });

  it('refuses to remove the last admin', () => {
    const oneAdmin = users.filter((user) => user.id !== 'a2');
    expect(validateRoleChange(oneAdmin, 'a1', ['author'])).toBe('last_admin');
  });

  it('ignores changes that keep admin or do not touch an admin', () => {
    const oneAdmin = users.filter((user) => user.id !== 'a2');
    expect(validateRoleChange(oneAdmin, 'a1', ['admin', 'author'])).toBeNull();
    expect(validateRoleChange(oneAdmin, 'r1', [])).toBeNull();
  });
});
