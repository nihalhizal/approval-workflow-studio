/**
 * Workflow model: roles, document statuses and the transition table.
 *
 * The table is the single definition of the workflow. The policy, the
 * transition function, the API and the UI (action buttons, state diagram)
 * all read it, so a rule exists in exactly one place.
 */

export const ROLES = ['author', 'reviewer', 'publisher', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const DOCUMENT_STATUSES = [
  'draft',
  'in_review',
  'changes_requested',
  'approved',
  'published',
  'archived',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** Statuses in which the author may still change the content. */
export const EDITABLE_STATUSES: readonly DocumentStatus[] = ['draft', 'changes_requested'];

/**
 * Who may perform a transition, relative to the document's author:
 * - `owner`: only the author of the document
 * - `not_owner`: anyone except the author (separation of duties)
 * - `any`: role alone decides
 */
export type ActorRule = 'owner' | 'not_owner' | 'any';

export interface TransitionDefinition {
  readonly from: readonly DocumentStatus[];
  readonly to: DocumentStatus;
  readonly role: Role;
  readonly actor: ActorRule;
  readonly comment: 'required' | 'optional';
  readonly label: string;
}

export const TRANSITIONS = {
  submit: {
    from: ['draft'],
    to: 'in_review',
    role: 'author',
    actor: 'owner',
    comment: 'optional',
    label: 'Submit for review',
  },
  withdraw: {
    from: ['in_review'],
    to: 'draft',
    role: 'author',
    actor: 'owner',
    comment: 'optional',
    label: 'Withdraw',
  },
  request_changes: {
    from: ['in_review'],
    to: 'changes_requested',
    role: 'reviewer',
    actor: 'not_owner',
    comment: 'required',
    label: 'Request changes',
  },
  approve: {
    from: ['in_review'],
    to: 'approved',
    role: 'reviewer',
    actor: 'not_owner',
    comment: 'optional',
    label: 'Approve',
  },
  resubmit: {
    from: ['changes_requested'],
    to: 'in_review',
    role: 'author',
    actor: 'owner',
    comment: 'optional',
    label: 'Resubmit for review',
  },
  publish: {
    from: ['approved'],
    to: 'published',
    role: 'publisher',
    actor: 'not_owner',
    comment: 'optional',
    label: 'Publish',
  },
  archive: {
    from: ['published'],
    to: 'archived',
    role: 'admin',
    actor: 'any',
    comment: 'optional',
    label: 'Archive',
  },
} as const satisfies Record<string, TransitionDefinition>;

export type TransitionAction = keyof typeof TRANSITIONS;
export const TRANSITION_ACTIONS = Object.keys(TRANSITIONS) as TransitionAction[];

export function isTransitionAction(value: string): value is TransitionAction {
  return Object.hasOwn(TRANSITIONS, value);
}

export function getTransition(action: TransitionAction): TransitionDefinition {
  return TRANSITIONS[action];
}

/**
 * Transitions that represent work someone is waiting for. Withdrawing and
 * archiving are available but nobody waits on them, so they do not put a
 * document in anyone's inbox.
 */
export const TASK_ACTIONS: readonly TransitionAction[] = [
  'submit',
  'request_changes',
  'approve',
  'resubmit',
  'publish',
];

/** Transitions that leave the given status, in table order. */
export function transitionsFrom(status: DocumentStatus): TransitionAction[] {
  return TRANSITION_ACTIONS.filter((action) => getTransition(action).from.includes(status));
}

/** The person performing an action. */
export interface Actor {
  readonly id: string;
  readonly roles: readonly Role[];
}

/** The workflow-relevant part of a document; content fields live elsewhere. */
export interface WorkflowDocument {
  readonly id: string;
  readonly authorId: string;
  readonly status: DocumentStatus;
  /** Incremented on every change; used for optimistic concurrency. */
  readonly version: number;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}
