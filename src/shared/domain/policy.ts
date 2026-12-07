/**
 * Authorization policy: role-based access plus separation of duties.
 *
 * The client calls it to decide which actions to offer; the server calls it
 * again before every change, so hiding a button is never the only guard.
 */
import {
  EDITABLE_STATUSES,
  TASK_ACTIONS,
  getTransition,
  isTransitionAction,
  transitionsFrom,
  type Actor,
  type ActorRule,
  type Role,
  type TransitionAction,
  type WorkflowDocument,
} from './model.ts';

export type DocumentAction = 'view' | 'edit' | 'comment' | TransitionAction;

/** Actions that do not concern a single document. */
export type Capability = 'create_document' | 'manage_roles' | 'view_audit_log';

export type DenialReason =
  /** Drafts are private to their author and admins. */
  | 'not_visible'
  /** The action does not apply to the document's current status. */
  | 'invalid_status'
  /** The actor lacks the role the action needs. */
  | 'missing_role'
  /** Only the author may do this. */
  | 'not_owner'
  /** Separation of duties: authors may not review or publish their own work. */
  | 'own_document';

export type Decision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: DenialReason; readonly requiredRole?: Role };

export type Denial = Extract<Decision, { allowed: false }>;

/** A refusal as an error value, keeping the reason and any missing role. */
export interface Forbidden {
  readonly code: 'forbidden';
  readonly reason: DenialReason;
  readonly requiredRole?: Role;
}

export function forbidden(denial: Denial): Forbidden {
  return denial.requiredRole === undefined
    ? { code: 'forbidden', reason: denial.reason }
    : { code: 'forbidden', reason: denial.reason, requiredRole: denial.requiredRole };
}

const ALLOW: Decision = { allowed: true };
const deny = (reason: DenialReason, requiredRole?: Role): Decision =>
  requiredRole === undefined
    ? { allowed: false, reason }
    : { allowed: false, reason, requiredRole };

const CAPABILITY_ROLES: Record<Capability, Role> = {
  create_document: 'author',
  manage_roles: 'admin',
  view_audit_log: 'admin',
};

export function hasRole(actor: Actor, role: Role): boolean {
  return actor.roles.includes(role);
}

export function isOwner(actor: Actor, document: WorkflowDocument): boolean {
  return actor.id === document.authorId;
}

export function decideCapability(actor: Actor, capability: Capability): Decision {
  const role = CAPABILITY_ROLES[capability];
  return hasRole(actor, role) ? ALLOW : deny('missing_role', role);
}

/**
 * Decides whether `actor` may perform `action` on `document`.
 *
 * Checks run from the most general to the most specific — visibility,
 * status, role, then the actor rule — so the reason names the first thing
 * that stands in the way.
 */
export function decide(actor: Actor, action: DocumentAction, document: WorkflowDocument): Decision {
  const visible =
    document.status !== 'draft' || isOwner(actor, document) || hasRole(actor, 'admin');
  if (!visible) return deny('not_visible');
  if (action === 'view') return ALLOW;

  if (action === 'comment') {
    if (document.status === 'archived') return deny('invalid_status');
    return actor.roles.length > 0 ? ALLOW : deny('missing_role');
  }

  if (action === 'edit') {
    if (!EDITABLE_STATUSES.includes(document.status)) return deny('invalid_status');
    if (!hasRole(actor, 'author')) return deny('missing_role', 'author');
    return checkActorRule('owner', actor, document);
  }

  if (!isTransitionAction(action)) return deny('invalid_status');
  const transition = getTransition(action);
  if (!transition.from.includes(document.status)) return deny('invalid_status');
  if (!hasRole(actor, transition.role)) return deny('missing_role', transition.role);
  return checkActorRule(transition.actor, actor, document);
}

export function can(actor: Actor, action: DocumentAction, document: WorkflowDocument): boolean {
  return decide(actor, action, document).allowed;
}

/** The workflow tasks waiting for `actor` on `document` (see `TASK_ACTIONS`). */
export function availableTasks(actor: Actor, document: WorkflowDocument): TransitionAction[] {
  return transitionsFrom(document.status).filter(
    (action) => TASK_ACTIONS.includes(action) && can(actor, action, document),
  );
}

function checkActorRule(rule: ActorRule, actor: Actor, document: WorkflowDocument): Decision {
  switch (rule) {
    case 'owner':
      return isOwner(actor, document) ? ALLOW : deny('not_owner');
    case 'not_owner':
      return isOwner(actor, document) ? deny('own_document') : ALLOW;
    case 'any':
      return ALLOW;
  }
}

const ROLE_LABELS: Record<Role, string> = {
  author: 'Author',
  reviewer: 'Reviewer',
  publisher: 'Publisher',
  admin: 'Admin',
};

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

/** A sentence explaining a denial, for tooltips and error messages. */
export function describeDenial(decision: Decision): string | null {
  if (decision.allowed) return null;
  switch (decision.reason) {
    case 'not_visible':
      return 'Drafts are visible only to their author and admins.';
    case 'invalid_status':
      return 'This action is not available in the document’s current status.';
    case 'missing_role':
      return decision.requiredRole === undefined
        ? 'You need a role to do this.'
        : `You need the ${roleLabel(decision.requiredRole)} role to do this.`;
    case 'not_owner':
      return 'Only the document’s author can do this.';
    case 'own_document':
      return 'You cannot review or publish a document you wrote.';
  }
}

export type RoleChangeError = 'last_admin';

/**
 * Validates a role change against the whole user list. The workspace must
 * always keep at least one admin, or nobody could manage roles again.
 */
export function validateRoleChange(
  users: readonly Actor[],
  targetId: string,
  nextRoles: readonly Role[],
): RoleChangeError | null {
  const target = users.find((user) => user.id === targetId);
  if (target === undefined || !hasRole(target, 'admin') || nextRoles.includes('admin')) {
    return null;
  }
  const remainingAdmins = users.filter(
    (user) => user.id !== targetId && hasRole(user, 'admin'),
  ).length;
  return remainingAdmins === 0 ? 'last_admin' : null;
}
